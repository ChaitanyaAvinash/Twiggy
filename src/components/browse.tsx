"use client";

import { useEffect, useState } from "react";
import type { searchRestaurants } from "@/lib/commerce/catalog";
import { CUISINES, type User } from "@/lib/commerce/types";
import { api, rupees } from "./api";
import { CUISINE_STYLE, DishArt } from "./art";

type Results = Awaited<ReturnType<typeof searchRestaurants>>;
const IDEAS = ["Something spicy under ₹300", "Dinner for two, not too spicy", "A dessert under 150", "My usual"];
const FILTERS = { fast: ["Within 30 min", "max_eta_minutes=30"], cheap: ["Under ₹200", "max_price=200"], top: ["Rated 4+", "min_rating=4"], veg: ["Veg dishes", "veg_only=true"] } as const;
type Filter = keyof typeof FILTERS;

export function Browse({ user, onAsk }: { user: User; onAsk: (text: string) => void }) {
  const [ask, setAsk] = useState("");
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [filters, setFilters] = useState<Filter[]>([]);
  const [data, setData] = useState<Results | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      const params = new URLSearchParams(filters.map((f) => FILTERS[f][1].split("=") as [string, string]));
      params.set("include_closed", "true");
      params.set("limit", "50");
      if (query.trim()) params.set("query", query.trim());
      if (cuisine) params.set("cuisine", cuisine);
      api<Results>(`/api/restaurants?${params}`)
        .then((r) => { if (!stale) { setData(r); setError(""); } })
        .catch((e) => { if (!stale) setError(e.message); });
    }, query ? 250 : 0);
    return () => { stale = true; clearTimeout(timer); };
  }, [query, cuisine, filters, user]);

  return (
    <div>
      <section className="relative overflow-hidden bg-turmeric px-4 py-10 sm:px-8 sm:py-14">
        <div className="relative z-10 max-w-xl">
          <h1 className="text-4xl leading-tight font-bold sm:text-5xl">What are you hungry for, {user.name}?</h1>
          <form className="mt-5 flex rounded-xl bg-card p-1.5 shadow-lg" onSubmit={(e) => { e.preventDefault(); if (ask.trim()) onAsk(ask); }}>
            <input className="min-w-0 flex-1 bg-transparent px-3 text-lg outline-none" aria-label="Ask Genie for food" maxLength={1000}
              placeholder="Ask Genie for anything" value={ask} onChange={(e) => setAsk(e.target.value)} />
            <button className="btn shrink-0">Ask Genie</button>
          </form>
          <div className="mt-3 flex flex-wrap gap-2">
            {IDEAS.map((t) => <button key={t} onClick={() => onAsk(t)} className="rounded-lg bg-ink/10 px-3 py-1 font-semibold hover:bg-ink/20">{t}</button>)}
          </div>
        </div>
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-96 xl:block" aria-hidden>
          <DishArt name="Veg Dum Biryani" className="absolute top-6 right-28 w-60" />
          <DishArt name="Masala Dosa" className="absolute -right-12 -bottom-12 w-56" />
          <DishArt name="Gulab Jamun" className="absolute -top-10 -right-6 w-36" />
        </div>
      </section>

      <div className="px-4 py-6 sm:px-8">
        <nav aria-label="Cuisines" className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-3 sm:-mx-8 sm:px-8">
          {CUISINES.map((c) => (
            <button key={c} aria-pressed={cuisine === c} onClick={() => setCuisine(cuisine === c ? "" : c)} className="group w-20 shrink-0 text-center">
              <span className={`mx-auto grid size-20 place-items-center rounded-full ring-leaf ring-offset-2 ring-offset-paper transition-shadow ${CUISINE_STYLE[c]!.bg} ${cuisine === c ? "ring-3" : "group-hover:ring-2"}`}>
                <DishArt name={CUISINE_STYLE[c]!.dish} className="w-16" />
              </span>
              <span className={`mt-1 block text-sm leading-tight ${cuisine === c ? "font-semibold text-leaf" : ""}`}>{c}</span>
            </button>
          ))}
        </nav>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input type="search" className="field max-w-72" aria-label="Search dishes or restaurants" placeholder="Search dishes or restaurants"
            value={query} onChange={(e) => setQuery(e.target.value)} />
          {(Object.keys(FILTERS) as Filter[]).map((f) => (
            <button key={f} aria-pressed={filters.includes(f)}
              onClick={() => setFilters(filters.includes(f) ? filters.filter((x) => x !== f) : [...filters, f])}
              className={`rounded-lg border px-3 py-2 ${filters.includes(f) ? "border-leaf bg-leaf text-white" : "border-line bg-card hover:border-leaf"}`}>
              {FILTERS[f][0]}
            </button>
          ))}
        </div>

        <h2 className="mt-6 text-2xl font-bold">
          {cuisine || "Restaurants"} in {user.city}{data && <span className="font-sans text-base font-normal text-muted"> {data.total_restaurants} to choose from</span>}
        </h2>
        {error && <p role="alert" className="mt-2 text-chilli">{error}</p>}
        {data && query.trim() && !data.exact_match && data.restaurants.length > 0 && <p className="mt-1">Nothing matches “{query.trim()}” exactly. These are the closest.</p>}
        {data && query.trim() && data.hidden_for_safety.length > 0 && (
          <p className="mt-1 text-muted">Left out for you: {data.hidden_for_safety.map((h) => `${h.dish} (${h.reasons.join(", ").replaceAll("_", " ")})`).join("; ")}.</p>
        )}
        {data?.restaurants.length === 0 && (
          <div className="mt-4 rounded-xl bg-card p-6">
            <p className="text-lg font-semibold">Nothing here fits that.</p>
            <button className="mt-2 text-leaf underline" onClick={() => { setQuery(""); setCuisine(""); setFilters([]); }}>Clear search and filters</button>
          </div>
        )}
        <ul className="mt-4 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {!data && !error && Array.from({ length: 6 }, (_, i) => <li key={i} className="h-60 animate-pulse rounded-2xl bg-line/60" />)}
          {data?.restaurants.map((r) => <RestaurantCard key={r.id} r={r} />)}
        </ul>
      </div>
    </div>
  );
}

function RestaurantCard({ r }: { r: Results["restaurants"][number] }) {
  const names = [...new Set(r.matching_dishes.map((d) => d.name.replace(/ \(.*/, "")))];
  return (
    <li>
      <a href={`#/r/${r.id}`} className={`group block overflow-hidden rounded-2xl border border-line bg-card transition-shadow hover:shadow-lg ${r.is_open ? "" : "grayscale"}`}>
        <div className={`relative h-32 overflow-hidden ${CUISINE_STYLE[r.cuisine]?.bg}`}>
          {(names.length > 1 ? names : [...names, CUISINE_STYLE[r.cuisine]!.dish]).slice(0, 3).map((n, i) => (
            <DishArt key={n} name={n} className={`absolute w-32 transition-transform duration-300 group-hover:-translate-y-1 ${["-left-3 top-5", "left-1/2 top-2 -translate-x-1/2", "-right-3 top-6"][i]}`} />
          ))}
          <span className="absolute bottom-2 left-2 rounded-md bg-card px-2 py-0.5 font-semibold">{r.is_open ? `${r.delivery_eta_minutes} min` : "Closed"}</span>
        </div>
        <div className="p-4">
          <p className="flex items-start justify-between gap-2">
            <span className="font-display text-xl leading-tight font-semibold">{r.name}</span>
            <Rating value={r.rating} />
          </p>
          <p className="text-muted">{r.cuisine}, {r.distance_km} km</p>
          <p className="mt-1 truncate">{names.join(", ")}</p>
          <p className="mt-1 text-muted">Dishes from {rupees(r.lowest_price)}</p>
        </div>
      </a>
    </li>
  );
}

export function Rating({ value }: { value: number }) {
  return <span aria-label={`Rated ${value} out of 5`} className={`shrink-0 rounded-md px-1.5 text-white ${value >= 4 ? "bg-leaf" : "bg-[#8a6400]"}`}>★ {value.toFixed(1)}</span>;
}
