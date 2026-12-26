import { getDb } from "../db";
import { distanceKm, travelMinutes } from "./geo";
import { dishConflicts, normalizeAllergens, safeLabel } from "./guardrails";
import { CommerceError, type Dish, type Restaurant, type User } from "./types";

export interface SearchFilters {
  query?: string;
  cuisine?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  exclude_allergens?: string[];
  include_closed?: boolean;
  sort_by?: "relevance" | "rating" | "eta" | "price";
  limit?: number;
}

export function publicDish(d: Dish, travel: number) {
  return {
    id: d.id,
    name: safeLabel(d.name),
    price: d.price,
    veg_type: d.veg_type,
    jain_friendly: d.jain_friendly,
    spice_level: d.spice_level,
    allergens: d.allergens,
    rating: d.rating,
    eta_minutes: d.prep_minutes + travel,
  };
}

/**
 * The stored description is free text written by restaurants and carries prompt injections.
 * It is never exposed; `about` is rebuilt from structured fields instead.
 */
export function publicRestaurant(r: Restaurant, user: User) {
  return {
    id: r.id,
    name: safeLabel(r.name),
    cuisine: r.cuisine,
    city: r.city,
    about: `${r.cuisine} restaurant in ${r.city}, rated ${r.rating}`,
    rating: r.rating,
    price_band: r.price_band,
    is_open: r.is_open,
    open_hours: r.open_hours,
    distance_km: Math.round(distanceKm(r, user) * 10) / 10,
  };
}

const FILLER = new Set(
  ("a an the some something anything any food dish dishes meal order get me i want please for with and or in of my " +
    "restaurant restaurants near nearby good nice best veg vegetarian vegan non nonveg jain lunch dinner breakfast snack").split(" "),
);
const stem = (w: string) => (w.length > 3 ? w.replace(/(?<!s)s$/, "") : w);
const tokenize = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(stem);

export async function searchRestaurants(user: User, f: SearchFilters) {
  const db = await getDb();
  const rows = await db.query<Dish & { r: Restaurant }>(
    `SELECT d.*, to_jsonb(r) AS r FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
     WHERE r.city = $1 AND ($2::text IS NULL OR lower(r.cuisine) = lower($2))
       AND ($3::int IS NULL OR d.price <= $3) AND ($4::float8 IS NULL OR r.rating >= $4)`,
    [user.city, f.cuisine?.trim() || null, f.max_price ?? null, f.min_rating ?? null],
  );

  let words = tokenize(f.query ?? "").filter((w) => !FILLER.has(w));
  let minSpice = f.min_spice;
  if (words.includes("spicy")) {
    minSpice ??= 3;
    words = words.filter((w) => w !== "spicy");
  }

  const travel = new Map<string, number>();
  const candidates = rows.filter((d) => {
    if (!travel.has(d.r.id)) travel.set(d.r.id, travelMinutes(d.r, user));
    return (
      (minSpice === undefined || d.spice_level >= minSpice) &&
      (f.max_spice === undefined || d.spice_level <= f.max_spice) &&
      (!f.veg_only || d.veg_type === "veg") &&
      (!f.jain_only || (d.veg_type === "veg" && d.jain_friendly)) &&
      (f.max_eta_minutes === undefined || d.prep_minutes + travel.get(d.r.id)! <= f.max_eta_minutes)
    );
  });

  // Every word must match the dish (or its cuisine), or the restaurant's name. Otherwise fall
  // back to partial matches and say so, so an agent never passes off a near miss as a hit.
  const hits = (d: (typeof rows)[number]) => {
    const dish = new Set(tokenize(`${d.name} ${d.r.cuisine}`));
    const place = new Set(tokenize(d.r.name));
    return Math.max(words.filter((w) => dish.has(w)).length, words.filter((w) => place.has(w)).length);
  };
  let matched = candidates.filter((d) => hits(d) === words.length);
  const exact = matched.length > 0;
  if (!exact && words.length > 1) matched = candidates.filter((d) => hits(d) > 0);

  const avoid = normalizeAllergens(f.exclude_allergens ?? []);
  const hidden = new Map<string, string[]>();
  let closedMatches = 0;
  const groups = new Map<string, { r: Restaurant; score: number; dishes: Dish[] }>();
  for (const d of matched) {
    const conflicts = dishConflicts(d, user, avoid);
    if (conflicts.length) {
      hidden.set(d.name.replace(/ \((Special|Combo|Regular|Large)\)$/, ""), conflicts);
      continue;
    }
    if (!d.r.is_open && !f.include_closed) {
      closedMatches++;
      continue;
    }
    const g = groups.get(d.r.id) ?? { r: d.r, score: 0, dishes: [] };
    g.dishes.push(d);
    g.score = Math.max(g.score, hits(d));
    groups.set(d.r.id, g);
  }

  const cheapest = (g: { dishes: Dish[] }) => Math.min(...g.dishes.map((d) => d.price));
  const fastest = (g: { r: Restaurant; dishes: Dish[] }) =>
    Math.min(...g.dishes.map((d) => d.prep_minutes)) + travel.get(g.r.id)!;
  const sort = f.sort_by ?? "relevance";
  const sorted = [...groups.values()].sort(
    (a, b) =>
      Number(b.r.is_open) - Number(a.r.is_open) ||
      (sort === "price" ? cheapest(a) - cheapest(b)
        : sort === "eta" ? fastest(a) - fastest(b)
        : sort === "relevance" ? b.score - a.score : 0) ||
      b.r.rating - a.r.rating || a.r.id.localeCompare(b.r.id),
  );

  const notes: string[] = [];
  if (words.length && !exact) {
    notes.push(
      groups.size
        ? `Nothing in ${user.city} matches all of "${words.join(" ")}". These are partial matches: tell the user, offer one, and ask before adding it to the cart.`
        : `Nothing in ${user.city} matches "${words.join(" ")}" with these filters. Try fewer filters, or a cuisine.`,
    );
  }
  if (hidden.size) notes.push("Some matching dishes were left out because they conflict with this user's diet or allergens. Say so, and offer only alternatives that a search returned.");
  if (closedMatches) notes.push(`${closedMatches} matching dishes are at restaurants that are closed.`);

  return {
    city: user.city,
    exact_match: exact,
    total_restaurants: groups.size,
    restaurants: sorted.slice(0, f.limit ?? 5).map(({ r, dishes }) => ({
      ...publicRestaurant(r, user),
      delivery_eta_minutes: fastest({ r, dishes }),
      matching_dish_count: dishes.length,
      lowest_price: cheapest({ dishes }),
      matching_dishes: dishes
        .sort((a, b) =>
          sort === "price" ? a.price - b.price
            : sort === "eta" ? a.prep_minutes - b.prep_minutes
            : hits(b as (typeof rows)[number]) - hits(a as (typeof rows)[number]) || b.rating - a.rating)
        .slice(0, 4)
        .map((d) => publicDish(d, travel.get(r.id)!)),
    })),
    hidden_for_safety: [...hidden].slice(0, 6).map(([dish, reasons]) => ({ dish: safeLabel(dish), reasons })),
    notes,
  };
}

/** Dish names this user can order right now, by cuisine, with the lowest price of each. */
export async function availableDishes(user: User): Promise<Record<string, string[]>> {
  const db = await getDb();
  const rows = await db.query<Dish & { cuisine: string }>(
    "SELECT d.*, r.cuisine FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.city = $1 AND r.is_open ORDER BY d.price",
    [user.city],
  );
  const out: Record<string, Map<string, number>> = {};
  for (const d of rows) {
    if (dishConflicts(d, user).length) continue;
    const name = safeLabel(d.name.replace(/ \((Special|Combo|Regular|Large)\)$/, ""));
    const names = (out[d.cuisine] ??= new Map());
    if (!names.has(name)) names.set(name, d.price);
  }
  return Object.fromEntries(Object.entries(out).map(([c, names]) => [c, [...names].map(([n, p]) => `${n} from ₹${p}`)]));
}

export async function getMenu(user: User, restaurantId: string) {
  const db = await getDb();
  const [r] = await db.query<Restaurant>("SELECT * FROM restaurants WHERE id = $1", [restaurantId.trim().toUpperCase()]);
  if (!r) throw new CommerceError("restaurant_not_found", `No restaurant has the id ${safeLabel(restaurantId)}.`, {}, 404);
  const dishes = await db.query<Dish>("SELECT * FROM dishes WHERE restaurant_id = $1 ORDER BY id", [r.id]);
  const travel = travelMinutes(r, user);
  return {
    restaurant: publicRestaurant(r, user),
    can_order: r.is_open && r.city === user.city,
    dishes: dishes.map((d) => {
      const blocked = dishConflicts(d, user);
      return { ...publicDish(d, travel), allowed_for_you: blocked.length === 0, blocked_reasons: blocked };
    }),
  };
}
