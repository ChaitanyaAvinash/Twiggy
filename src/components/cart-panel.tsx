"use client";

import { useEffect, useState } from "react";
import type { OrderView } from "@/lib/commerce/orders";
import { api, ApiError, rupees } from "./api";
import { DishArt } from "./art";
import { PreviewCard, VegMark, type Cart, type Preview } from "./cards";

/** Checkout without the chat. It goes through the same preview and confirmation ids as the agent. */
export function CartPanel({ cart, locked, onCart, onPlaced }: {
  cart: Cart | null; locked: boolean; onCart: (c: Cart) => void; onPlaced: () => void;
}) {
  const [check, setCheck] = useState<{ id: string; cart: Cart; address?: string; second?: string[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const contents = JSON.stringify(cart?.items);
  useEffect(() => setCheck(null), [contents]); // an edited cart needs a new preview

  async function attempt(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  const setQuantity = (dish_id: string, quantity: number) =>
    attempt(async () => onCart(await api<Cart>("/api/cart", "POST", { dish_id, quantity, mode: "set" })));
  const review = () => attempt(async () => {
    const p = await api<Preview>("/api/cart/preview", "POST", {});
    setCheck({ id: p.confirmation_id, cart: p.cart, address: p.delivery_address });
  });
  const place = () => attempt(async () => {
    try {
      await api<OrderView>("/api/orders", "POST", { confirmation_id: check!.id });
      setCheck(null);
      onPlaced();
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== "second_confirmation_required") throw e;
      setCheck({ id: e.details.confirmation_id, cart: e.details.cart, second: e.details.reasons });
    }
  });

  if (!cart?.items.length)
    return (
      <div className="grid justify-items-center py-10 text-center">
        <DishArt name="Thali" className="w-32 opacity-50 grayscale" />
        <h2 className="mt-4 text-2xl font-bold">Your cart is empty</h2>
        <p className="text-muted">Pick a dish, or ask Genie to choose.</p>
      </div>
    );
  if (check)
    return (
      <>
        <PreviewCard cart={check.cart} address={check.address} second={check.second} disabled={busy}
          onAnswer={(yes) => (yes === "Yes" ? void place() : setCheck(null))} />
        {error && <p role="alert" className="mt-3 font-semibold text-chilli">{error}</p>}
      </>
    );
  return (
    <>
      <h2 className="text-2xl font-bold">Your cart</h2>
      <p className="text-muted"><a className="underline" href={`#/r/${cart.restaurant?.id}`}>{cart.restaurant?.name}</a>, about {cart.eta_minutes} minutes</p>
      <ul className="mt-3 divide-y divide-line">
        {cart.items.map((i) => (
          <li key={i.dish_id} className="flex items-center gap-3 py-3">
            <DishArt name={i.name} className="w-14 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="flex items-start gap-1.5 leading-tight"><span className="mt-0.5"><VegMark type={i.veg_type} /></span>{i.name}</p>
              <div className="mt-1.5 flex items-center justify-between">
                <span className="flex items-center rounded-lg border border-line">
                  <button aria-label={`One less ${i.name}`} disabled={busy || locked} className="px-3 py-0.5" onClick={() => setQuantity(i.dish_id, i.quantity - 1)}>−</button>
                  <span className="tabular-nums">{i.quantity}</span>
                  <button aria-label={`One more ${i.name}`} disabled={busy || locked} className="px-3 py-0.5" onClick={() => setQuantity(i.dish_id, i.quantity + 1)}>+</button>
                </span>
                <span className="font-semibold tabular-nums">{rupees(i.line_total)}</span>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="flex justify-between border-t-2 border-ink pt-3 text-xl font-semibold"><span>Total</span><span className="tabular-nums">{rupees(cart.total)}</span></p>
      <p className="text-sm text-muted">Delivery and taxes included</p>
      {cart.warnings.map((w) => <p key={w} className="mt-2 rounded-lg bg-turmeric-soft p-2">{w}</p>)}
      {error && <p role="alert" className="mt-3 font-semibold text-chilli">{error}</p>}
      <button className="btn mt-4 w-full py-3 text-lg" disabled={busy || locked} onClick={review}>Review order</button>
    </>
  );
}
