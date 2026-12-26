import { createAgentUIStreamResponse, type UIMessage } from "ai";
import { z } from "zod";
import { rateLimit } from "@/lib/commerce/auth";
import { CommerceError } from "@/lib/commerce/types";
import { createGenie } from "@/lib/genie/agent";
import { costUsd, createModel, modelInfo } from "@/lib/genie/model";
import { body, clientIp, requireUser, route } from "@/lib/http";

export const maxDuration = 300;

const input = z.object({
  messages: z.array(z.looseObject({ role: z.enum(["user", "assistant"]), parts: z.array(z.looseObject({ type: z.string() })) })).min(1).max(200),
});

export const POST = route(async (req) => {
  const user = await requireUser(req);
  const messages = (await body(req, input)).messages as unknown as UIMessage[];
  const last = messages.at(-1)!;
  if (last.role !== "user" || JSON.stringify(last).length > 4000)
    throw new CommerceError("bad_message", "Send one user message of up to 4,000 characters.", {}, 400);
  const info = modelInfo();
  if (!info) throw new CommerceError("no_model", "Genie has no AI model configured. Set GEMINI_API_KEY, GROQ_API_KEY or OPENROUTER_API_KEY.", {}, 503);
  await rateLimit(`chat:${user.id}`, 60, 600);
  await rateLimit(`chat-ip:${clientIp(req)}`, 400, 3600);

  const mcpUrl = new URL("/mcp", process.env.APP_URL || req.url).toString();
  const stats = { queuedMs: 0, model: info.models[0]! };
  const { agent, close } = await createGenie({ user, messages, model: createModel(info, stats), mcpUrl });
  return createAgentUIStreamResponse({
    agent,
    uiMessages: messages.slice(-30),
    abortSignal: req.signal,
    onEnd: close,
    messageMetadata: ({ part }) =>
      part.type === "finish"
        ? {
            model: stats.model,
            queuedMs: stats.queuedMs,
            inputTokens: part.totalUsage.inputTokens ?? 0,
            outputTokens: part.totalUsage.outputTokens ?? 0,
            costUsd: costUsd(stats.model, part.totalUsage.inputTokens ?? 0, part.totalUsage.outputTokens ?? 0),
          }
        : undefined,
    onError: (e) => {
      console.error(e);
      return "Genie could not finish that. Nothing was ordered in this step. Please try again.";
    },
  });
});
