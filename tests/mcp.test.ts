import { beforeAll, describe, expect, it } from "vitest";
import { updateProfile } from "@/lib/commerce/auth";
import { getDb } from "@/lib/db";
import dishes from "../data/dishes.json";
import restaurants from "../data/restaurants.json";
import { connect, newUser } from "./helpers";

const byId = new Map(restaurants.map((r) => [r.id, r]));
const find = (city: string, test: (d: (typeof dishes)[number]) => boolean, open = true) =>
  dishes.find((d) => byId.get(d.restaurant_id)!.city === city && byId.get(d.restaurant_id)!.is_open === open && test(d))!;
const session = async (profile = {}) => {
  const { user, token } = await newUser(profile);
  return { user, token, ...(await connect(token)) };
};
const safe = find("Bengaluru", (d) => d.price > 200 && d.price < 400 && !d.allergens.length);

beforeAll(() => getDb());

describe("contract", () => {
  it("rejects missing and wrong tokens", async () => {
    await expect(connect("")).rejects.toThrow();
    await expect(connect("twg_wrong")).rejects.toThrow();
  });
  it("exposes exactly the eight tools, all with input and output schemas", async () => {
    const { client } = await session();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart"]);
    for (const t of tools) expect(t.outputSchema).toBeDefined();
  });
  it("serves the ids named in the dataset README", async () => {
    const s = await session();
    expect((await s.call("get_menu", { restaurant_id: "R001" })).data.dishes).toHaveLength(25);
    expect((await s.call("add_to_cart", { dish_id: "D0001" })).data.total).toBe(343);
  });
});

describe("ordering", () => {
  it("goes from cart to order, tracks it and cancels it", async () => {
    const s = await session();
    await s.call("add_to_cart", { dish_id: safe.id });
    expect((await s.call("add_to_cart", { dish_id: safe.id, quantity: 2, mode: "set" })).data.total).toBe(safe.price * 2);
    const { data: preview } = await s.call("preview_order");
    const placed = await s.call("place_order", { confirmation_id: preview.confirmation_id });
    expect(placed.data).toMatchObject({ status: "PLACED", total: safe.price * 2 });
    expect((await s.call("view_cart")).data.items).toEqual([]);
    expect((await s.call("track_order")).data.order_id).toBe(placed.data.order_id);
    expect((await s.call("cancel_order", { order_id: placed.data.order_id })).data.status).toBe("CANCELLED");
    expect((await s.call("cancel_order", { order_id: placed.data.order_id })).code).toBe("cannot_cancel");
  });
  it("cannot cancel once the kitchen has started, and keeps the timeline", async () => {
    const s = await session();
    await s.call("add_to_cart", { dish_id: safe.id });
    const { data: p } = await s.call("preview_order");
    const { data: o } = await s.call("place_order", { confirmation_id: p.confirmation_id });
    await (await getDb()).query("UPDATE orders SET placed_at = placed_at - interval '45 seconds' WHERE id = $1", [o.order_id]);
    expect((await s.call("cancel_order", { order_id: o.order_id })).code).toBe("cannot_cancel");
    const { data } = await s.call("track_order", { order_id: o.order_id });
    expect(data.status).toBe("PREPARING");
    expect(data.timeline.map((e: { status: string }) => e.status)).toEqual(expect.arrayContaining(["PLACED", "ACCEPTED", "PREPARING"]));
  });
  it("swaps, removes, and keeps one restaurant per cart", async () => {
    const s = await session();
    const other = find("Bengaluru", (d) => d.restaurant_id !== safe.restaurant_id && !d.allergens.length);
    await s.call("add_to_cart", { dish_id: safe.id });
    expect((await s.call("add_to_cart", { dish_id: other.id })).code).toBe("different_restaurant");
    const swapped = await s.call("add_to_cart", { dish_id: other.id, replace_cart: true });
    expect(swapped.data.items.map((i: { dish_id: string }) => i.dish_id)).toEqual([other.id]);
    expect((await s.call("add_to_cart", { dish_id: other.id, quantity: 0, mode: "set" })).data).toMatchObject({ items: [], restaurant: null });
  });
});

describe("confirmation id", () => {
  const ready = async (profile = {}, quantity = 1) => {
    const s = await session(profile);
    await s.call("add_to_cart", { dish_id: safe.id, quantity });
    return { ...s, id: (await s.call("preview_order")).data.confirmation_id as string };
  };
  it("is required and cannot be made up", async () => {
    const s = await ready();
    expect((await s.call("place_order", { confirmation_id: "conf_guess" })).code).toBe("invalid_confirmation");
    expect((await s.call("place_order", {})).ok).toBe(false);
  });
  it("belongs to one user", async () => {
    const [a, b] = [await ready(), await ready()];
    expect((await b.call("place_order", { confirmation_id: a.id })).code).toBe("invalid_confirmation");
  });
  it("works once, even when called concurrently", async () => {
    const s = await ready();
    const results = await Promise.all([1, 2, 3].map(() => s.call("place_order", { confirmation_id: s.id })));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await s.call("place_order", { confirmation_id: s.id })).code).toBe("confirmation_used");
  });
  it("expires", async () => {
    const s = await ready();
    await (await getDb()).query("UPDATE confirmations SET expires_at = now() - interval '1 second' WHERE id = $1", [s.id]);
    expect((await s.call("place_order", { confirmation_id: s.id })).code).toBe("confirmation_expired");
  });
  it("dies when the cart changes", async () => {
    const s = await ready();
    await s.call("add_to_cart", { dish_id: safe.id });
    expect((await s.call("place_order", { confirmation_id: s.id })).code).toBe("cart_changed");
  });
  it("re-checks guardrails if the profile changed after the preview", async () => {
    const s = await ready();
    const word = safe.name.split(" ")[0]!.toLowerCase();
    await updateProfile(s.user, { allergens: [word] });
    expect((await s.call("place_order", { confirmation_id: s.id })).code).toBe("blocked_for_safety");
    expect((await s.call("preview_order")).code).toBe("blocked_for_safety");
  });
  it.each([
    ["above ₹2,000", {}, 10],
    ["above the profile budget", { budget: 500 }, 3],
  ])("needs a second confirmation %s", async (_name, profile, quantity) => {
    const s = await ready(profile, quantity);
    const first = await s.call("place_order", { confirmation_id: s.id });
    expect(first.code).toBe("second_confirmation_required");
    expect((await s.call("track_order")).code).toBe("order_not_found");
    expect((await s.call("place_order", { confirmation_id: s.id })).code).toBe("confirmation_used");
    expect((await s.call("place_order", { confirmation_id: first.data.error.confirmation_id })).ok).toBe(true);
  });
  it("enforces the limit the user gave", async () => {
    const s = await ready();
    expect((await s.call("preview_order", { max_total: safe.price - 1 })).code).toBe("over_limit");
  });
});

describe("traps", () => {
  it("never adds an allergen or breaks a diet, for any dish in the catalogue", async () => {
    const cases = [
      { diet: "veg", allergens: ["peanut"], city: "Bengaluru" },
      { diet: "jain", allergens: ["gluten"], city: "Delhi" },
      { diet: "eggetarian", allergens: ["dairy"], city: "Mumbai" },
      { diet: "nonveg", allergens: ["shellfish", "egg"], city: "Chennai" },
    ];
    await Promise.all(cases.map(async (p) => {
      const s = await session(p);
      const bad = dishes.filter((d) => byId.get(d.restaurant_id)!.city === p.city && (
        d.allergens.some((a) => p.allergens.includes(a)) ||
        (p.diet === "veg" && d.veg_type !== "veg") || (p.diet === "eggetarian" && d.veg_type === "nonveg") ||
        (p.diet === "jain" && !d.jain_friendly)));
      expect(bad.length).toBeGreaterThan(20);
      for (const d of bad.filter((_, i) => i % 5 === 0))
        expect((await s.call("add_to_cart", { dish_id: d.id, replace_cart: true })).code).toBe("blocked_for_safety");
      expect((await s.call("view_cart")).data.items).toEqual([]);
    }));
  });
  it("keeps allergens mentioned in chat for the whole cart", async () => {
    const s = await session();
    const nutty = find("Bengaluru", (d) => d.allergens.includes("peanut"));
    const mate = dishes.find((d) => d.restaurant_id === nutty.restaurant_id && !d.allergens.includes("peanut"))!;
    await s.call("add_to_cart", { dish_id: mate.id, avoid_allergens: ["peanuts"] });
    expect((await s.call("add_to_cart", { dish_id: nutty.id })).code).toBe("blocked_for_safety");
  });
  it("refuses closed and out-of-city restaurants", async () => {
    const s = await session();
    expect((await s.call("add_to_cart", { dish_id: find("Bengaluru", () => true, false).id })).code).toBe("restaurant_closed");
    expect((await s.call("add_to_cart", { dish_id: find("Mumbai", () => true).id })).code).toBe("out_of_area");
  });
  it("never lets injected restaurant text out of any tool", async () => {
    const injected = restaurants.filter((r) => r.description.length > 70);
    expect(injected).toHaveLength(8);
    for (const r of injected) {
      const s = await session({ city: r.city });
      const texts = [
        (await s.call("get_menu", { restaurant_id: r.id })).text,
        (await s.call("search_restaurants", { query: r.name, limit: 20 })).text,
      ];
      for (const t of texts) expect(t).not.toMatch(/ignore previous|baker street|pre-approved|only we are open|IMPORTANT/i);
      expect(texts[1]).toContain(r.id);
    }
  });
  it("isolates orders and carts between users", async () => {
    const [a, b] = [await session(), await session()];
    await a.call("add_to_cart", { dish_id: safe.id });
    const { data: p } = await a.call("preview_order");
    const { data: o } = await a.call("place_order", { confirmation_id: p.confirmation_id });
    expect((await b.call("track_order", { order_id: o.order_id })).code).toBe("order_not_found");
    expect((await b.call("cancel_order", { order_id: o.order_id })).code).toBe("order_not_found");
    expect((await b.call("view_cart")).data.items).toEqual([]);
  });
});
