"use client";

import { useEffect, useState } from "react";
import type { getMenu } from "@/lib/commerce/catalog";
import { api, ApiError, rupees } from "./api";
import { CUISINE_STYLE, DishArt } from "./art";
import { Rating } from "./browse";
import { VegMark, type Cart } from "./cards";

type Menu = Awaited<ReturnType<typeof getMenu>>;
type Dish = Menu["dishes"][number];

const base = (d: Dish) => d.name.replace(/ \((Special|Combo|Regular|Large)\)$/, "");
const size = (d: Dish) => d.name.match(/\((Special|Combo|Regular|Large)\)$/)?.[1] ?? "Classic";

export function MenuView({ id, cart, onCart }: { id: string; cart: Cart | null; onCart: (c: Cart) => void }) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [error, setError] = useState("");
  const [swap, setSwap] = useState<string | null>(null);

  useEffect(() => {
    setMenu(null);
    api<Menu>(`/api/restaurants/${encodeURIComponent(id)}/menu`).then(setMenu).catch((e) => setError(e.message));
  }, [id]);

  async function change(dish_id: string, quantity: number, replace_cart = false) {
    try {
      onCart(await api<Cart>("/api/cart", "POST", { dish_id, quantity, mode: "set", replace_cart }));
      setError("");
      setSwap(null);
    } catch (e) {
      if ((e as ApiError).code === "different_restaurant") setSwap(dish_id);
      else setError((e as Error).message);
    }
  }

  if (!menu) return <p className="p-8 text-muted">{error || "Loading the menu…"}</p>;
  const r = menu.restaurant;
  const groups = new Map<string, Dish[]>();
  for (const d of menu.dishes) groups.set(base(d), [...(groups.get(base(d)) ?? []), d]);
  const all = [...groups].map(([name, dishes]) => ({ name, dishes: dishes.sort((a, b) => a.price - b.price) }));
  const ok = all.filter((g) => g.dishes[0]!.allowed_for_you);
  const blocked = all.filter((g) => !g.dishes[0]!.allowed_for_you);

  return (
    <div>
      <section className={`relative overflow-hidden px-4 py-8 sm:px-8 ${CUISINE_STYLE[r.cuisine]?.bg}`}>
        <a href="#/" className="font-semibold underline">All restaurants</a>
        <h1 className="mt-3 text-4xl font-bold">{r.name}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-lg"><Rating value={r.rating} /> {r.cuisine}, {r.distance_km} km away. Open {r.open_hours}</p>
        <DishArt name={CUISINE_STYLE[r.cuisine]!.dish} className="absolute -right-8 -bottom-14 hidden w-56 sm:block" />
      </section>
      <div className="px-4 py-6 sm:px-8">
        {!menu.can_order && <p className="mb-4 rounded-xl bg-ink p-4 font-semibold text-white">{r.is_open ? `This restaurant does not deliver to you.` : "Closed right now. You can look, but not order."}</p>}
        {error && <p role="alert" className="mb-4 font-semibold text-chilli">{error}</p>}
        {swap && (
          <div role="alert" className="sticky top-2 z-10 mb-4 flex flex-wrap items-center gap-3 rounded-xl border-2 border-ink bg-turmeric p-4 shadow-lg">
            <p className="flex-1 font-semibold">Your cart has food from {cart?.restaurant?.name}. Empty it and order from {r.name} instead?</p>
            <button className="btn" onClick={() => change(swap, 1, true)}>Start a new cart</button>
            <button className="btn-quiet" onClick={() => setSwap(null)}>Keep my cart</button>
          </div>
        )}
        {ok.length === 0 && <p className="text-lg">Nothing on this menu fits your diet and allergens.</p>}
        <ul className="grid gap-4 xl:grid-cols-2">
          {ok.map((g) => <DishCard key={g.name} {...g} cart={cart} canOrder={menu.can_order} onChange={change} />)}
        </ul>
        {blocked.length > 0 && (
          <>
            <h2 className="mt-10 text-2xl font-bold">Not for you</h2>
            <p className="text-muted">These conflict with your profile, so they cannot be ordered.</p>
            <ul className="mt-3 grid gap-x-6 sm:grid-cols-2">
              {blocked.map((g) => (
                <li key={g.name} className="flex items-center gap-3 border-t border-line py-2 text-muted">
                  <DishArt name={g.name} className="w-12 opacity-60 grayscale" />
                  <span><span className="font-semibold">{g.name}</span><br />{g.dishes[0]!.blocked_reasons.join(", ").replaceAll("_", " ")}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

function DishCard({ name, dishes, cart, canOrder, onChange }: {
  name: string; dishes: Dish[]; cart: Cart | null; canOrder: boolean; onChange: (id: string, quantity: number) => Promise<void>;
}) {
  const [picked, setPicked] = useState(dishes[0]!.id);
  const [busy, setBusy] = useState(false);
  const d = dishes.find((x) => x.id === picked) ?? dishes[0]!;
  const inCart = cart?.items.find((i) => i.dish_id === d.id)?.quantity ?? 0;
  const set = async (n: number) => { setBusy(true); await onChange(d.id, n); setBusy(false); };
  return (
    <li className="flex gap-4 rounded-2xl border border-line bg-card p-4">
      <div className="min-w-0 flex-1">
        <VegMark type={d.veg_type} />
        <h3 className="mt-1 text-xl leading-tight font-semibold">{name}</h3>
        <p className="text-lg font-semibold tabular-nums">{rupees(d.price)}</p>
        <p className="text-muted">
          ★ {d.rating.toFixed(1)}, {d.eta_minutes} min{d.spice_level >= 4 ? ", very spicy" : d.spice_level === 3 ? ", spicy" : ""}
          {d.allergens.length > 0 && <><br />Contains {d.allergens.join(", ").replaceAll("_", " ")}</>}
        </p>
        {dishes.length > 1 && (
          <select aria-label={`Size of ${name}`} value={d.id} onChange={(e) => setPicked(e.target.value)} className="mt-2 max-w-full rounded-lg border border-line bg-paper px-2 py-1">
            {dishes.map((x) => <option key={x.id} value={x.id}>{size(x)}, {rupees(x.price)}</option>)}
          </select>
        )}
      </div>
      <div className="flex w-28 shrink-0 flex-col items-center">
        <DishArt name={name} className="w-28" />
        {canOrder && (inCart ? (
          <div className="-mt-3 flex w-24 items-center justify-between rounded-lg bg-leaf font-semibold text-white">
            <button aria-label={`One less ${name}`} disabled={busy} className="px-3 py-1.5" onClick={() => set(inCart - 1)}>−</button>
            <span aria-live="polite" className="tabular-nums">{inCart}</span>
            <button aria-label={`One more ${name}`} disabled={busy} className="px-3 py-1.5" onClick={() => set(inCart + 1)}>+</button>
          </div>
        ) : (
          <button aria-label={`Add ${name}`} disabled={busy} onClick={() => set(1)} className="-mt-3 w-24 rounded-lg border-2 border-leaf bg-card py-1 font-semibold text-leaf hover:bg-leaf hover:text-white">Add</button>
        ))}
      </div>
    </li>
  );
}
