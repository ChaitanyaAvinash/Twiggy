import { createGoogle } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { APICallError, wrapLanguageModel, type LanguageModel } from "ai";

/** Models in order of preference. Later ones are used while earlier ones are out of quota or overloaded. */
const PROVIDERS = {
  google: { key: "GEMINI_API_KEY", models: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-flash-lite"] },
  groq: { key: "GROQ_API_KEY", models: ["openai/gpt-oss-120b"] },
  openrouter: { key: "OPENROUTER_API_KEY", models: ["google/gemini-3.5-flash-lite"] },
} as const;

/** USD per million input and output tokens, used to report cost. GENIE_INPUT_COST and GENIE_OUTPUT_COST override it. */
const PRICES: Record<string, [number, number]> = {
  "gemini-3.5-flash-lite": [0.3, 2.5],
  "gemini-3.1-flash-lite": [0.25, 1.5],
  "gemini-2.5-flash-lite": [0.1, 0.4],
  "openai/gpt-oss-120b": [0.15, 0.6],
  "google/gemini-3.5-flash-lite": [0.3, 2.5],
};

export type ModelInfo = { provider: keyof typeof PROVIDERS; apiKey: string; models: string[]; label: string };

/** The first provider with a key wins. Returns null when none is configured. GENIE_MODEL may list several, separated by commas. */
export function modelInfo(): ModelInfo | null {
  for (const provider of Object.keys(PROVIDERS) as (keyof typeof PROVIDERS)[]) {
    const apiKey = process.env[PROVIDERS[provider].key]?.trim();
    if (!apiKey) continue;
    const chosen = process.env.GENIE_MODEL?.split(",").map((m) => m.trim()).filter(Boolean) ?? [];
    const models = chosen.length ? chosen : [...PROVIDERS[provider].models];
    return { provider, apiKey, models, label: `${provider}/${models[0]}` };
  }
  return null;
}

export function costUsd(model: string, inputTokens: number, outputTokens: number) {
  const [input, output] = PRICES[model] ?? [0, 0];
  return (inputTokens * Number(process.env.GENIE_INPUT_COST ?? input) + outputTokens * Number(process.env.GENIE_OUTPUT_COST ?? output)) / 1e6;
}

function providerModel(info: ModelInfo, id: string) {
  switch (info.provider) {
    case "google": return createGoogle({ apiKey: info.apiKey })(id);
    case "groq": return createGroq({ apiKey: info.apiKey })(id);
    case "openrouter":
      return createOpenRouter({ apiKey: info.apiKey, baseURL: process.env.OPENROUTER_BASE_URL || undefined })(id);
  }
}

const calls = new Map<string, number[]>();
const resting = new Map<string, { until: number; slow: boolean }>();

/** Keeps this process under GENIE_RPM calls a minute per model, so a free-tier key waits instead of failing. */
async function waitForSlot(id: string, limit: number) {
  const recent = calls.get(id) ?? [];
  calls.set(id, recent);
  for (;;) {
    const now = Date.now();
    while (recent.length && recent[0]! <= now - 60_000) recent.shift();
    if (recent.length < limit) return void recent.push(now);
    await new Promise((r) => setTimeout(r, recent[0]! + 60_000 - now + 50));
  }
}

class SlowStart extends Error {}

/** Runs a call, giving up if it has not started to answer in time. Once it has, it may take as long as it needs. */
async function startWithin<T>(ms: number, outer: AbortSignal | undefined, call: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  const slow = new AbortController();
  const signal = outer ? AbortSignal.any([outer, slow.signal]) : slow.signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new SlowStart(`no answer in ${ms} ms`));
      slow.abort();
    }, ms);
  });
  try {
    return await Promise.race([call(signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** How long to leave a model alone after this error, or null if another model would not help. */
export function restMs(error: unknown): number | null {
  if (error instanceof SlowStart) return 60_000;
  if (!APICallError.isInstance(error)) return null;
  if (error.statusCode === 429) return /per ?day/i.test(`${error.message} ${error.responseBody}`) ? 3_600_000 : 60_000;
  return error.statusCode === 503 || error.statusCode === 529 ? 60_000 : null;
}

export interface ModelStats {
  /** Time spent waiting for a rate-limit slot, so it can be told apart from model latency. */
  queuedMs: number;
  /** The model that answered last. */
  model: string;
}

type Runnable = ReturnType<typeof wrapLanguageModel>;

export function withFallback(models: { id: string; model: Runnable }[], stats: ModelStats, rpm = 0, slowStartMs = 8000): LanguageModel {
  return wrapLanguageModel({
    model: models[0]!.model,
    middleware: {
      wrapStream: async ({ params }) => {
        const awake = models.filter((m) => (resting.get(m.id)?.until ?? 0) <= Date.now());
        const tried = new Set<string>();
        let failure: unknown;

        const attempt = async ({ id, model }: (typeof models)[number], limited: boolean) => {
          if (rpm) {
            const start = Date.now();
            await waitForSlot(id, rpm);
            stats.queuedMs += Date.now() - start;
          }
          try {
            const result = limited
              ? await startWithin(slowStartMs, params.abortSignal, (abortSignal) => model.doStream({ ...params, abortSignal }))
              : await model.doStream(params);
            stats.model = id;
            return result;
          } catch (e) {
            const rest = restMs(e);
            if (!rest) throw e;
            if (!limited) tried.add(id);
            resting.set(id, { until: Date.now() + rest, slow: e instanceof SlowStart });
            console.warn(`${id} is unavailable: ${(e as APICallError).statusCode ?? (e as Error).message}`);
            failure = e;
          }
        };

        for (const [i, m] of awake.entries()) {
          const result = await attempt(m, i < awake.length - 1);
          if (result) return result;
        }
        // Nothing quick is left. A model that was only slow still works, so wait for it; with none, try them all once.
        const slow = models.filter((m) => resting.get(m.id)?.slow && !tried.has(m.id));
        for (const m of slow.length || awake.length ? slow : models) {
          const result = await attempt(m, false);
          if (result) return result;
        }
        throw failure;
      },
    },
  });
}

export function createModel(info: ModelInfo, stats: ModelStats): LanguageModel {
  // Wrapping brings every provider to the same model interface version.
  const models = info.models.map((id) => ({ id, model: wrapLanguageModel({ model: providerModel(info, id), middleware: [] }) }));
  return withFallback(models, stats, Number(process.env.GENIE_RPM || 0));
}
