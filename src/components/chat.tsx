"use client";

import type { DynamicToolUIPart, UIMessage } from "ai";
import { useEffect, useRef, useState } from "react";
import type { OrderView } from "@/lib/commerce/orders";
import { OrderCard, PreviewCard, type Cart, type Preview } from "./cards";
import { ToolTrace } from "./tool-trace";

const IDEAS = ["Something spicy under ₹300 in 30 minutes", "A light lunch", "Dinner for two", "My usual"];

function errorText(e: Error) {
  try {
    return JSON.parse(e.message).error.message as string;
  } catch {
    return e.message || "Genie could not reply. Please try again.";
  }
}

export function Chat({ messages, busy, waiting, error, onSend, onStop }: {
  messages: UIMessage[]; busy: boolean; waiting: boolean; error?: Error; onSend: (text: string) => void; onStop: () => void;
}) {
  const [input, setInput] = useState("");
  const end = useRef<HTMLDivElement>(null);
  // Braces matter: newer browsers return a promise here, which React would take for a cleanup function.
  useEffect(() => {
    void end.current?.scrollIntoView({ block: "end" });
  }, [messages, waiting]);

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto max-w-2xl space-y-5">
          {messages.length === 0 && (
            <>
              <h1 className="text-4xl font-bold">Ask Genie</h1>
              <p className="text-lg text-muted">Say what you feel like, how much to spend, or when you need it. Genie orders only after you say yes.</p>
              <div className="flex flex-wrap gap-2">{IDEAS.map((s) => <button key={s} className="btn-quiet" onClick={() => onSend(s)}>{s}</button>)}</div>
            </>
          )}
          {messages.map((m, i) => <Message key={m.id} message={m} onAnswer={i === messages.length - 1 && !busy ? onSend : undefined} />)}
          {!busy && !error && messages.at(-1)?.role === "assistant" && !messages.at(-1)!.parts.some((p) => p.type === "dynamic-tool" || (p.type === "text" && p.text)) && (
            <p className="text-chilli">Genie did not answer. Please send that again.</p>
          )}
          {waiting && <p className="animate-pulse text-muted">Genie is thinking…</p>}
          {error && <p role="alert" className="font-semibold text-chilli">{errorText(error)}</p>}
          <div ref={end} />
        </div>
      </div>
      <form className="border-t border-line bg-card p-3 sm:p-4" onSubmit={(e) => { e.preventDefault(); if (input.trim() && !busy) { onSend(input); setInput(""); } }}>
        <div className="mx-auto flex max-w-2xl gap-2">
          <input className="field text-lg" aria-label="Message Genie" placeholder="Tell Genie what you want" maxLength={1000} value={input} onChange={(e) => setInput(e.target.value)} />
          {busy ? <button type="button" className="btn-quiet" onClick={onStop}>Stop</button> : <button className="btn" disabled={!input.trim()}>Send</button>}
        </div>
      </form>
    </div>
  );
}

function Message({ message, onAnswer }: { message: UIMessage; onAnswer?: (text: string) => void }) {
  if (message.role === "user")
    return <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-leaf px-4 py-2 text-lg text-white">{message.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}</p>;

  const calls = message.parts.filter((p): p is DynamicToolUIPart & { state: "output-available" } => p.type === "dynamic-tool" && p.state === "output-available");
  const last = (test: (p: (typeof calls)[number]) => boolean) => calls.filter(test).at(-1)?.output as any;
  const placed = last((p) => ["place_order", "track_order", "cancel_order"].includes(p.toolName) && !(p.output as any).error) as OrderView | undefined;
  const second = last((p) => (p.output as any).error?.code === "second_confirmation_required")?.error as
    | { cart: Cart; reasons: string[] } | undefined;
  const preview = last((p) => p.toolName === "preview_order" && !(p.output as any).error) as Preview | undefined;

  return (
    <div className="space-y-2">
      {message.parts.map((p, i) =>
        p.type === "dynamic-tool" ? <ToolTrace key={p.toolCallId} part={p} />
          : p.type === "text" && p.text ? <p key={i} className="text-lg whitespace-pre-wrap">{p.text}</p> : null)}
      {placed ? <OrderCard key={placed.order_id} initial={placed} />
        : second ? <PreviewCard cart={second.cart} second={second.reasons} onAnswer={onAnswer} />
        : preview && <PreviewCard cart={preview.cart} address={preview.delivery_address} onAnswer={onAnswer} />}
    </div>
  );
}
