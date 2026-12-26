"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type DynamicToolUIPart, type UIMessage } from "ai";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { OrderView } from "@/lib/commerce/orders";
import type { User } from "@/lib/commerce/types";
import { api, rupees } from "./api";
import { OrderCard, PreviewCard, VegMark, type Cart, type Preview } from "./cards";
import { Settings } from "./settings";
import { ToolTrace } from "./tool-trace";

const STARTERS = ["Something spicy under ₹300 in 30 minutes", "A dessert under 150", "Dinner for two, not too spicy", "My usual"];

function errorText(e: Error) {
  try {
    return JSON.parse(e.message).error.message as string;
  } catch {
    return e.message || "Genie could not reply. Please try again.";
  }
}

export function Genie({ initialUser }: { initialUser: User }) {
  const router = useRouter();
  const [user, setUser] = useState(initialUser);
  const [settings, setSettings] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [input, setInput] = useState("");
  const [cart, setCart] = useState<Cart | null>(null);
  const [cartError, setCartError] = useState("");
  const { messages, sendMessage, status, error, stop } = useChat({ transport: new DefaultChatTransport({ api: "/api/chat" }) });
  const busy = status === "submitted" || status === "streaming";

  // Reload the cart each time a tool call finishes, so the panel follows the agent live.
  const finished = messages.reduce((n, m) => n + m.parts.filter((p) => p.type === "dynamic-tool" && p.state === "output-available").length, 0);
  const loadCart = useCallback(() => api<Cart>("/api/cart").then(setCart).catch((e) => setCartError(e.message)), []);
  useEffect(() => void loadCart(), [loadCart, finished, user]);

  const end = useRef<HTMLDivElement>(null);
  // Braces matter: newer browsers return a promise here, which React would take for a cleanup function.
  useEffect(() => {
    void end.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  const send = (text: string) => {
    if (!text.trim() || busy) return;
    void sendMessage({ text });
    setInput("");
  };
  const setQuantity = (dish_id: string, quantity: number) =>
    api<Cart>("/api/cart", "POST", { dish_id, quantity, mode: "set" }).then((c) => { setCart(c); setCartError(""); }).catch((e) => setCartError(e.message));

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center gap-4 border-b border-line bg-card px-4 py-3">
        <h1 className="text-2xl font-bold text-leaf">Twiggy Genie</h1>
        <p className="hidden flex-1 truncate text-muted sm:block">
          {user.address}. {user.diet}{user.allergens.length ? `, no ${user.allergens.join(", ").replaceAll("_", " ")}` : ""}
        </p>
        <button className="ml-auto underline" onClick={() => setSettings(true)}>Profile</button>
        <button className="underline" onClick={() => api("/api/auth/logout", "POST").then(() => router.refresh())}>Log out</button>
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[1fr_22rem]">
        <main className="flex min-h-0 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
            <div className="mx-auto max-w-2xl space-y-5">
              {messages.length === 0 && (
                <div className="pt-[8vh]">
                  <h2 className="text-4xl font-bold">What are you hungry for, {user.name}?</h2>
                  <div className="mt-6 flex flex-wrap gap-2">
                    {STARTERS.map((s) => <button key={s} className="btn-quiet" onClick={() => send(s)}>{s}</button>)}
                  </div>
                </div>
              )}
              {messages.map((m, i) => (
                <Message key={m.id} message={m} onAnswer={i === messages.length - 1 && !busy ? send : undefined} />
              ))}
              {status === "submitted" && <p className="animate-pulse text-muted">Genie is thinking…</p>}
              {error && <p role="alert" className="font-semibold text-chilli">{errorText(error)}</p>}
              <div ref={end} />
            </div>
          </div>
          <form className="border-t border-line bg-card p-4" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <div className="mx-auto flex max-w-2xl gap-2">
              <input className="field text-lg" aria-label="Message Genie" placeholder="Tell Genie what you want" maxLength={1000}
                value={input} onChange={(e) => setInput(e.target.value)} />
              {busy ? <button type="button" className="btn-quiet" onClick={() => void stop()}>Stop</button> : <button className="btn" disabled={!input.trim()}>Send</button>}
            </div>
          </form>
        </main>

        <button className="flex justify-between bg-turmeric px-4 py-3 font-semibold lg:hidden" aria-expanded={cartOpen} onClick={() => setCartOpen(!cartOpen)}>
          <span>{cartOpen ? "Hide cart" : `Cart (${cart?.item_count ?? 0})`}</span>
          <span>{rupees(cart?.total ?? 0)}</span>
        </button>
        <aside aria-label="Cart" className={`${cartOpen ? "block" : "hidden"} max-h-[45dvh] overflow-y-auto border-line bg-turmeric-soft p-5 lg:block lg:max-h-none lg:border-l`}>
          <h2 className="text-2xl font-bold">Your cart</h2>
          {cartError && <p role="alert" className="text-chilli">{cartError}</p>}
          {!cart?.items.length ? (
            <p className="mt-2 text-muted">Empty for now. Dishes appear here as Genie adds them.</p>
          ) : (
            <>
              <p className="text-muted">{cart.restaurant?.name}, about {cart.eta_minutes} minutes</p>
              <ul className="mt-3 divide-y divide-ink/15">
                {cart.items.map((i) => (
                  <li key={i.dish_id} className="py-3">
                    <p className="flex items-center gap-2"><VegMark type={i.veg_type} /><span className="flex-1">{i.name}</span>
                      <span className="tabular-nums">{rupees(i.line_total)}</span></p>
                    <div className="mt-1 flex items-center gap-3">
                      <button aria-label={`One less ${i.name}`} disabled={busy} className="size-8 rounded-lg bg-card font-semibold" onClick={() => setQuantity(i.dish_id, i.quantity - 1)}>−</button>
                      <span className="tabular-nums">{i.quantity}</span>
                      <button aria-label={`One more ${i.name}`} disabled={busy} className="size-8 rounded-lg bg-card font-semibold" onClick={() => setQuantity(i.dish_id, i.quantity + 1)}>+</button>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="flex justify-between border-t-2 border-ink pt-3 text-xl font-semibold"><span>Total</span><span className="tabular-nums">{rupees(cart.total)}</span></p>
              {cart.warnings.map((w) => <p key={w} className="mt-2 font-semibold">{w}</p>)}
              <button className="btn mt-4 w-full" disabled={busy} onClick={() => send("Show me the order preview")}>Review order</button>
            </>
          )}
        </aside>
      </div>
      {settings && <Settings user={user} onSaved={setUser} onClose={() => setSettings(false)} />}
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
