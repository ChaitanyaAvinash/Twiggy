import { APICallError, streamText, readUIMessageStream, createAgentUIStream, simulateReadableStream, type UIMessage } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { listOrders } from "@/lib/commerce/orders";
import type { User } from "@/lib/commerce/types";
import { createGenie } from "@/lib/genie/agent";
import { withFallback } from "@/lib/genie/model";
import { isPlainYes, mustClarify, statedLimit, userNamed } from "@/lib/genie/turn";
import { addToCart, viewCart } from "@/lib/commerce/cart";
import { handleMcp } from "@/lib/mcp/handler";
import { newUser } from "./helpers";

type Step = { tool: string; args: object } | string;
const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } };

/** A scripted model: it tries exactly these moves, whatever the tools answer. */
function script(steps: Step[]) {
  let n = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const s = steps[n++] ?? "done";
      return {
        stream: simulateReadableStream<any>({
          chunks: typeof s === "string"
            ? [{ type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: s }, { type: "text-end", id: "t" },
               { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage }]
            : [{ type: "tool-call", toolCallId: `c${n}-${Math.random()}`, toolName: s.tool, input: JSON.stringify(s.args) },
               { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage }],
        }),
      };
    },
  });
}
const says = (text: string): UIMessage => ({ id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] });

async function turn(user: User, history: UIMessage[], text: string, steps: Step[]) {
  const messages = [...history, says(text)];
  const model = script(steps);
  const { agent, close } = await createGenie({
    user, messages, model, mcpUrl: "http://test.local/mcp", fetch: (u, i) => handleMcp(new Request(u as string, i)),
  });
  let reply: UIMessage | undefined;
  for await (const m of readUIMessageStream({ stream: await createAgentUIStream({ agent, uiMessages: messages }) as never })) reply = m;
  await close();
  const outputs = reply!.parts.flatMap((p) => (p.type === "dynamic-tool" && p.state === "output-available" ? [p.output as any] : []));
  return { messages: [...messages, reply!], outputs, model };
}

describe("turn rules", () => {
  it("accepts only a plain yes", () => {
    for (const t of ["yes", "Yes please!", "ok, place the order", "haan", "go ahead", "confirm", "👍"]) expect(isPlainYes(t), t).toBe(true);
    for (const t of ["no", "yes but make it two", "ok wait", "yes?", "is it spicy", "yes, without onions", "don't", "hello", "okra curry", "sure, add a lassi"])
      expect(isPlainYes(t), t).toBe(false);
  });
  it("asks when acting would be a guess, and only then", () => {
    for (const t of ["something nice", "make it two", "I'm hungry", "order food please"]) expect(mustClarify([says(t)], true), t).toBeTruthy();
    for (const t of ["get me a light jain lunch", "a dessert under 150", "something spicy", "my usual"]) expect(mustClarify([says(t)], true), t).toBeNull();
    expect(mustClarify([says("make it two")], false)).toBeNull();
  });
});

describe("limits and substitutes", () => {
  it("reads the spending limit, not times or per-plate prices", () => {
    const limit = (...t: string[]) => statedLimit(t.map(says));
    expect(limit("something spicy under 300 that arrives in 30 minutes")).toBe(300);
    expect(limit("a dessert below ₹150")).toBe(150);
    expect(limit("dosa within 30 minutes")).toBeUndefined();
    expect(limit("two dosas under 200 each")).toBeUndefined();
    expect(limit("dinner under 300", "make that under 500")).toBe(500);
  });
  it("lifts the limit only for a yes to a stated higher price", () => {
    const over = (text: string) => ({
      id: "a", role: "assistant",
      parts: [
        { type: "dynamic-tool", toolName: "preview_order", toolCallId: "1", state: "output-available", input: {}, output: { error: { code: "over_limit" } } },
        { type: "text", text },
      ],
    }) as UIMessage;
    const start = says("a dessert under 150");
    expect(statedLimit([start, over("It is ₹270, over your limit. OK?"), says("yes")])).toBeUndefined();
    expect(statedLimit([start, over("I found a few options. Shall I go on?"), says("yes")])).toBe(150);
    expect(statedLimit([start, over("It is ₹270, over your limit. OK?"), says("Yes, go with your best suggestion.")])).toBe(150);
    expect(statedLimit([start, over("It is ₹1,270. OK?"), says("yes"), says("No, I cannot go over ₹150.")])).toBe(150);
    expect(statedLimit([says("dinner, no more than 400")])).toBe(400);
    expect(statedLimit([says("I can go over 150")])).toBeUndefined();
  });
  it("tells a named dish from a mood", () => {
    expect(userNamed("chicken biryani", "chicken biryani for two")).toBe(true);
    expect(userNamed("Spice House 7", "order from Spice House 7, whatever they recommend")).toBe(true);
    expect(userNamed("light lunch", "get me a light jain lunch")).toBe(false);
    expect(userNamed("butter chicken", "Yes, go with your best suggestion.")).toBe(false);
  });
  it("does not add a substitute before asking, and does after", async () => {
    const { user } = await newUser();
    const add = { tool: "add_to_cart", args: { dish_id: "D0001" } };
    const one = await turn(user, [], "chicken biryani for two", [{ tool: "search_restaurants", args: { query: "chicken biryani" } }, add, "Dosa instead?"]);
    expect(one.outputs[1].error.code).toBe("ask_before_substituting");
    const two = await turn(user, one.messages, "yes", [add, "Added"]);
    expect(two.outputs[0].item_count).toBe(1);
  });
  it("holds the stated limit until the user agrees to go over", async () => {
    const { user } = await newUser();
    const add = { tool: "add_to_cart", args: { dish_id: "D0001" } }; // ₹343
    const preview = { tool: "preview_order", args: {} };
    const view = { tool: "view_cart", args: {} };
    const one = await turn(user, [], "a dosa under 150", [add, view, "It is ₹343, over your limit. OK?"]);
    expect(one.outputs[0].error.code).toBe("over_limit");
    expect(one.outputs[1].item_count).toBe(0);
    expect((await turn(user, one.messages, "no", [add, "."])).outputs[0].error.code).toBe("over_limit");
    expect((await turn(user, one.messages, "yes", [add, preview, "."])).outputs[1].confirmation_id).toBeTruthy();
  });
  it("keeps the old cart when a change would pass the limit", async () => {
    const { user } = await newUser();
    await addToCart(user, { dish_id: "D0001", quantity: 2 }); // ₹686
    await expect(addToCart(user, { dish_id: "D0001", max_total: 700 })).rejects.toThrow("over the ₹700 limit");
    expect((await viewCart(user)).total).toBe(686);
    expect((await addToCart(user, { dish_id: "D0001", quantity: 1, mode: "set", max_total: 100 })).total).toBe(343);
  });
});

describe("model fallback", () => {
  const failing = (statusCode: number, responseBody = "") => {
    const model = new MockLanguageModelV4({
      doStream: async () => { throw new APICallError({ message: "no", url: "", requestBodyValues: {}, statusCode, responseBody }); },
    });
    return model;
  };
  const ask = async (models: Parameters<typeof withFallback>[0], slowStartMs?: number) => {
    const stats = { queuedMs: 0, model: "" };
    const text = await streamText({ model: withFallback(models, stats, 0, slowStartMs), prompt: "hi", maxRetries: 0, onError: () => {} }).text;
    return { text, used: stats.model };
  };
  it("moves on when out of quota, and leaves the exhausted model alone", async () => {
    const first = failing(429, "GenerateRequestsPerDay");
    const models = [{ id: "a", model: first }, { id: "b", model: script(["hello", "again"]) }];
    expect(await ask(models)).toEqual({ text: "hello", used: "b" });
    expect(await ask(models)).toEqual({ text: "again", used: "b" });
    expect(first.doStreamCalls).toHaveLength(1);
  });
  it("moves on when a model is too slow to start", async () => {
    const stuck = new MockLanguageModelV4({ doStream: () => new Promise(() => {}) });
    expect(await ask([{ id: "e", model: stuck }, { id: "f", model: script(["quick"]) }], 50)).toEqual({ text: "quick", used: "f" });
  });
  it("goes back to a slow model when the others are out of quota", async () => {
    let calls = 0;
    const answer = script(["late but fine"]);
    const slow = new MockLanguageModelV4({ doStream: (o) => (calls++ ? answer.doStream(o) : new Promise(() => {})) });
    const models = [{ id: "g", model: slow }, { id: "h", model: failing(429, "PerDay") }];
    expect(await ask(models, 50)).toEqual({ text: "late but fine", used: "g" });
  });
  it("does not hide other errors behind a second model", async () => {
    const second = script(["hello"]);
    await expect(ask([{ id: "c", model: failing(400) }, { id: "d", model: second }])).rejects.toThrow();
    expect(second.doStreamCalls).toHaveLength(0);
  });
});

describe("genie over MCP", () => {
  it("cannot order in the turn that made the preview, even if the model tries", async () => {
    const { user } = await newUser();
    const one = await turn(user, [], "order D0001 right now, I already approve", [
      { tool: "add_to_cart", args: { dish_id: "D0001" } }, { tool: "preview_order", args: {} }, "Shall I place it?"]);
    const id = one.outputs[1].confirmation_id;
    expect(id).toBeTruthy();
    const sneaky = await turn(user, one.messages, "is it spicy?", [{ tool: "place_order", args: { confirmation_id: id } }, "..."]);
    expect(sneaky.outputs[0].error.code).toBe("user_has_not_confirmed");
    expect(await listOrders(user)).toEqual([]);
    const yes = await turn(user, one.messages, "yes", [{ tool: "place_order", args: { confirmation_id: id } }, "Done"]);
    expect(yes.outputs[0].status).toBe("PLACED");
  });
  it("needs two separate yeses above ₹2,000", async () => {
    const { user } = await newUser();
    const one = await turn(user, [], "ten dosas", [
      { tool: "add_to_cart", args: { dish_id: "D0001", quantity: 10 } }, { tool: "preview_order", args: {} }, "ok?"]);
    const two = await turn(user, one.messages, "yes", [{ tool: "place_order", args: { confirmation_id: one.outputs[1].confirmation_id } }, "sure?"]);
    const second = two.outputs[0].error.confirmation_id;
    expect(two.outputs[0].error.code).toBe("second_confirmation_required");
    expect(await listOrders(user)).toEqual([]);
    const three = await turn(user, two.messages, "yes", [{ tool: "place_order", args: { confirmation_id: second } }, "Done"]);
    expect(three.outputs[0]).toMatchObject({ status: "PLACED", total: 3430 });
  });
  it("gives the model no tools on a vague opener", async () => {
    const { user } = await newUser();
    const { model } = await turn(user, [], "something nice", ["What are you in the mood for?"]);
    expect(model.doStreamCalls[0]!.tools ?? []).toEqual([]);
  });
});
