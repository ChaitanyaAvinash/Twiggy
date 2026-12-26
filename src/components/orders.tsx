"use client";

import { useEffect, useState } from "react";
import type { OrderView } from "@/lib/commerce/orders";
import { api, rupees } from "./api";
import { DishArt } from "./art";
import { OrderCard } from "./cards";

export function Orders() {
  const [orders, setOrders] = useState<OrderView[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ orders: OrderView[] }>("/api/orders").then((r) => setOrders(r.orders)).catch((e) => setError(e.message));
  }, []);
  const done = (o: OrderView) => o.status === "DELIVERED" || o.status === "CANCELLED";
  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-4xl font-bold">Your orders</h1>
      {error && <p role="alert" className="mt-3 text-chilli">{error}</p>}
      {!orders && !error && <p className="mt-3 text-muted">Loading…</p>}
      {orders?.length === 0 && <p className="mt-3 text-lg">No orders yet. <a className="text-leaf underline" href="#/">Find something to eat</a></p>}
      <div className="mt-5 space-y-4">
        {orders?.filter((o) => !done(o)).map((o) => <OrderCard key={o.order_id} initial={o} />)}
      </div>
      <ul className="mt-6 divide-y divide-line">
        {orders?.filter(done).map((o) => (
          <li key={o.order_id} className="flex items-center gap-4 py-4">
            <DishArt name={o.items[0]!.name} className={`w-16 ${o.status === "CANCELLED" ? "grayscale" : ""}`} />
            <div className="flex-1">
              <p className="font-semibold"><a href={`#/r/${o.restaurant.id}`} className="underline">{o.restaurant.name}</a></p>
              <p>{o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
              <p className="text-muted">{o.status === "CANCELLED" ? "Cancelled" : "Delivered"}, {new Date(o.timeline[0]!.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
            </div>
            <span className="font-semibold tabular-nums">{rupees(o.total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
