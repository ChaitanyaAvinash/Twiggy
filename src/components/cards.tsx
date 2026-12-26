"use client";

import { useEffect, useState } from "react";
import type { cartView, previewOrder } from "@/lib/commerce/cart";
import type { OrderView } from "@/lib/commerce/orders";
import { ORDER_FLOW } from "@/lib/commerce/types";
import { rupees } from "./api";

export type Cart = ReturnType<typeof cartView>;
export type Preview = Awaited<ReturnType<typeof previewOrder>>;

/** The square-and-dot mark printed on every food packet in India. */
export function VegMark({ type }: { type: string }) {
  const color = type === "veg" ? "border-green-700 text-green-700" : type === "egg" ? "border-amber-600 text-amber-600" : "border-red-800 text-red-800";
  return (
    <span role="img" aria-label={type} className={`inline-grid size-4 shrink-0 place-items-center border-2 ${color}`}>
      <span className="size-1.5 rounded-full bg-current" />
    </span>
  );
}

export function Lines({ cart }: { cart: Cart }) {
  return (
    <ul className="divide-y divide-line">
      {cart.items.map((i) => (
        <li key={i.dish_id} className="flex items-center gap-2 py-2">
          <VegMark type={i.veg_type} />
          <span className="flex-1">{i.quantity} × {i.name}</span>
          <span className="tabular-nums">{rupees(i.line_total)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Drawn from the tool result, so the user sees the real cart whatever the model writes. */
export function PreviewCard({ cart, address, second, disabled, onAnswer }: {
  cart: Cart; address?: string; second?: string[]; disabled?: boolean; onAnswer?: (text: string) => void;
}) {
  return (
    <section className={`rounded-xl border-2 bg-card p-4 ${second ? "border-turmeric" : "border-leaf"}`}>
      <h3 className="text-lg font-bold">{second ? "Please confirm once more" : "Check your order"}</h3>
      {second && <p className="font-semibold">Not placed yet: {second.join(" and ")}.</p>}
      <p className="text-muted">{cart.restaurant?.name}, about {cart.eta_minutes} minutes</p>
      <Lines cart={cart} />
      <p className="flex justify-between border-t-2 border-ink pt-2 text-lg font-semibold">
        <span>Total</span><span className="tabular-nums">{rupees(cart.total)}</span>
      </p>
      {address && <p className="mt-1 text-muted">To {address}</p>}
      {onAnswer && (
        <div className="mt-3 flex gap-2">
          <button className="btn" disabled={disabled} onClick={() => onAnswer("Yes")}>Yes, order it</button>
          <button className="btn-quiet" disabled={disabled} onClick={() => onAnswer("Not yet, I want to change something")}>Not yet</button>
        </div>
      )}
    </section>
  );
}

const STATUS_TEXT: Record<string, string> = {
  PLACED: "Order placed", ACCEPTED: "Restaurant accepted", PREPARING: "Being prepared",
  OUT_FOR_DELIVERY: "Out for delivery", DELIVERED: "Delivered", CANCELLED: "Cancelled",
};

/** Status changes are pushed over SSE while the card is on screen. */
export function OrderCard({ initial }: { initial: OrderView }) {
  const [order, setOrder] = useState(initial);
  const [problem, setProblem] = useState("");
  const id = initial.order_id;

  useEffect(() => {
    const source = new EventSource(`/api/orders/${id}/events`);
    source.onmessage = (e) => {
      const next = JSON.parse(e.data) as OrderView;
      setOrder(next);
      if (next.status === "DELIVERED" || next.status === "CANCELLED") source.close();
    };
    return () => source.close();
  }, [id]);

  async function cancel() {
    const res = await fetch(`/api/orders/${id}/cancel`, { method: "POST" });
    const data = await res.json();
    if (res.ok) setOrder(data);
    else setProblem(data.error.message);
  }

  const step = ORDER_FLOW.indexOf(order.status as (typeof ORDER_FLOW)[number]);
  return (
    <section className="rounded-xl bg-leaf p-4 text-white">
      <h3 aria-live="polite" className="text-xl font-bold">{STATUS_TEXT[order.status]}</h3>
      <p className="opacity-85">{order.restaurant.name}, {rupees(order.total)}, {order.order_id}</p>
      {order.status !== "CANCELLED" && (
        <div className="mt-3 flex gap-1" aria-hidden>
          {ORDER_FLOW.map((s, i) => <span key={s} className={`h-2 flex-1 rounded-full transition-colors ${i <= step ? "bg-turmeric" : "bg-white/25"}`} />)}
        </div>
      )}
      {order.can_cancel && <button onClick={cancel} className="mt-3 underline">Cancel order</button>}
      {problem && <p role="alert" className="mt-2">{problem}</p>}
    </section>
  );
}
