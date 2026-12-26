import type { UIMessage } from "ai";

/** Deterministic checks on the conversation. The model cannot talk its way past these. */

export function textOf(m: UIMessage | undefined): string {
  return m?.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").trim() ?? "";
}

const YES = /^(yes|yep|yeah|yup|ya|y|ok|okay|sure|confirm|confirmed|go ahead|proceed|do it|place it|place the order|place order|order it|looks good|sounds good|perfect|great|haan|han|haa|ha|ji|theek hai|thik hai|👍|✅)(?=$|[\s,.!])/iu;
// Anything that adds a condition, a change or a question is not a plain yes.
const NOT_PLAIN =
  /\?|\d|\b(no|not|nope|don'?t|dont|never|nahi|mat|but|wait|stop|cancel|hold|later|instead|change|swap|replace|make|add|remove|without|except|only|if|one|two|three|more|less|another|also)\b/i;

export function isPlainYes(text: string): boolean {
  const t = text.trim();
  return t.length <= 80 && YES.test(t) && !NOT_PLAIN.test(t);
}

/** Confirmation ids shown to the user in the reply directly before their latest message. */
export function offeredConfirmations(messages: UIMessage[]): Set<string> {
  const ids = new Set<string>();
  const previous = messages.at(-2);
  if (messages.at(-1)?.role !== "user" || previous?.role !== "assistant") return ids;
  for (const part of previous.parts) {
    if (part.type !== "dynamic-tool" || part.state !== "output-available") continue;
    const output = part.output as { confirmation_id?: string; error?: { confirmation_id?: string } } | null;
    const id = output?.confirmation_id ?? output?.error?.confirmation_id;
    if (id) ids.add(id);
  }
  return ids;
}

const VAGUE = new Set(
  ("a an the some something anything any food meal order me my i im am i'm want need get give please for us now today tonight hungry eat to " +
    "nice good tasty yummy great best delicious whatever you suggest recommend can could would like feel feeling craving hi hey hello genie").split(" "),
);
const REFERS_BACK = /^(please\s+)?(make|change|swap|double|remove|replace|cancel)\s+(it|that|this|them)\b|^(same|that one|another one|one more)\b/i;

/**
 * Ask versus act. Asks only when acting would be a guess: the opening message refers to something
 * that does not exist, or carries no dish, cuisine, taste, price or time to search with.
 */
export function mustClarify(messages: UIMessage[], cartIsEmpty: boolean): string | null {
  const text = textOf(messages.at(-1));
  if (messages.length > 1 || !cartIsEmpty) return null;
  if (REFERS_BACK.test(text)) return "The user refers to an earlier item, but the cart is empty and nothing has been discussed.";
  const words = text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
  if (words.every((w) => VAGUE.has(w))) return "The request has no dish, cuisine, taste, price or time to go on.";
  return null;
}

const MOOD = new Set(
  ("light heavy healthy mild hot spicy less more quick fast cheap filling sweet fresh cheesy savoury comfort lunch dinner breakfast snack " +
    "veg nonveg vegetarian vegan jain free gluten dairy food dish meal something anything options recommended").split(" "),
);
const tokens = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => (w.length > 3 ? w.replace(/(?<!s)s$/, "") : w));

/** True if a failed search was for something the user named, rather than for a mood or the model's own idea. */
export function userNamed(query: string, text: string): boolean {
  const said = new Set(tokens(text));
  const names = tokens(query).filter((w) => !MOOD.has(w) && !VAGUE.has(w));
  return names.length > 0 && names.every((w) => said.has(w));
}

const LIMIT = /(?:(?:not|n['’]t|\bnever|\bno)\s+(?:\w+\s+){0,2}(?:over|above|beyond|more than)|\b(?:under|below|within|less than|max(?:imum)?|up ?to|at most|not more than|limit(?: is)?(?: of)?|budget(?: is)?(?: of)?))\s*(?:₹|rs\.?|inr)?\s*(\d{2,6})\b(?!\s*(?:min|m\b|km|each|per|a plate|hour))/gi;

const amounts = (text: string) => (text.match(/\d[\d,]*/g) ?? []).map((n) => Number(n.replaceAll(",", "")));

/**
 * The spending limit the user last stated for this order. It stops applying once an order is
 * placed, or when the user says a plain yes to a reply that names a higher amount. "Go with your
 * suggestion" is not agreement to spend more.
 */
export function statedLimit(messages: UIMessage[]): number | undefined {
  let limit: number | undefined;
  let toldOver = false;
  for (const m of messages) {
    if (m.role === "user") {
      const text = textOf(m);
      if (toldOver && isPlainYes(text) && !/suggest|recommend|best|choose|pick|whatever/i.test(text)) limit = undefined;
      const found = [...text.matchAll(LIMIT)].at(-1);
      if (found) limit = Number(found[1]);
    } else {
      toldOver = false;
      for (const p of m.parts) {
        if (p.type !== "dynamic-tool" || p.state !== "output-available") continue;
        const out = p.output as { order_id?: string; error?: { code?: string } } | null;
        if (p.toolName === "place_order" && out?.order_id) limit = undefined;
        if (out?.error?.code === "over_limit") toldOver = amounts(textOf(m)).some((n) => n > (limit ?? Infinity));
      }
    }
  }
  return limit;
}
