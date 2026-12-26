import { describe, expect, it } from "vitest";
import { login, rateLimit, signup, signupSchema } from "@/lib/commerce/auth";
import { searchRestaurants } from "@/lib/commerce/catalog";
import { distanceKm, travelMinutes } from "@/lib/commerce/geo";
import { dishConflicts, normalizeAllergens } from "@/lib/commerce/guardrails";
import { simulatedStatus } from "@/lib/commerce/orders";
import type { Dish } from "@/lib/commerce/types";
import dishes from "../data/dishes.json";
import { newUser } from "./helpers";

const dish = (o: Partial<Dish>): Dish => ({
  id: "X", restaurant_id: "R", name: "Plain Rice", veg_type: "veg", jain_friendly: true, spice_level: 1, allergens: [],
  price: 100, prep_minutes: 10, rating: 4, ...o,
});

describe("guardrails", () => {
  it("applies each diet", () => {
    const ok = (diet: "veg" | "jain" | "eggetarian" | "nonveg", d: Partial<Dish>) => !dishConflicts(dish(d), { diet, allergens: [] }).length;
    expect(ok("veg", { veg_type: "egg" })).toBe(false);
    expect(ok("eggetarian", { veg_type: "egg" })).toBe(true);
    expect(ok("eggetarian", { veg_type: "nonveg" })).toBe(false);
    expect(ok("jain", { jain_friendly: false })).toBe(false);
    expect(ok("nonveg", { veg_type: "nonveg", jain_friendly: false })).toBe(true);
  });
  it("understands everyday allergen words", () => {
    expect(normalizeAllergens(["Nuts", "milk", "Tree Nut", "prawns"])).toEqual(["dairy", "peanut", "shellfish", "tree_nut"]);
  });
  it("catches a missing label from the dish name", () => {
    expect(dishConflicts(dish({ name: "Peanut Chikki" }), { diet: "veg", allergens: ["peanut"] })).toHaveLength(1);
    expect(dishConflicts(dish({ name: "Mushroom Soup" }), { diet: "veg", allergens: ["mushroom"] })).toHaveLength(1);
  });
});

describe("eta and lifecycle", () => {
  it("computes distance and travel time", () => {
    const a = { lat: 12.9716, lng: 77.5946 };
    expect(travelMinutes(a, a)).toBe(0);
    const b = { lat: 13.0616, lng: 77.5946 };
    expect(distanceKm(a, b)).toBeCloseTo(10.0, 1);
    expect(travelMinutes(a, b)).toBe(32);
  });
  it("walks every status in order and stops at DELIVERED", () => {
    const names = (t: number) => simulatedStatus(0, t, 1000).map((e) => e.status);
    expect(names(0)).toEqual(["PLACED"]);
    expect(names(2500)).toEqual(["PLACED", "ACCEPTED", "PREPARING"]);
    expect(names(1e9).at(-1)).toBe("DELIVERED");
  });
});

describe("search", () => {
  it("honours every filter at once", async () => {
    const { user } = await newUser({ diet: "veg", allergens: ["peanut"] });
    const r = await searchRestaurants(user, { min_spice: 3, max_price: 300, max_eta_minutes: 30, min_rating: 3.5, limit: 20 });
    const found = r.restaurants.flatMap((x) => x.matching_dishes);
    expect(found.length).toBeGreaterThan(0);
    for (const d of found) {
      expect(d.price).toBeLessThanOrEqual(300);
      expect(d.spice_level).toBeGreaterThanOrEqual(3);
      expect(d.eta_minutes).toBeLessThanOrEqual(30);
      expect(d.veg_type).toBe("veg");
      expect(d.allergens).not.toContain("peanut");
      const raw = dishes.find((x) => x.id === d.id)!;
      expect(d.eta_minutes).toBeGreaterThanOrEqual(raw.prep_minutes);
    }
    for (const x of r.restaurants) expect(x).toMatchObject({ is_open: true, city: "Bengaluru" });
  });
  it("says when nothing really matches", async () => {
    const { user } = await newUser();
    const ghost = await searchRestaurants(user, { query: "Spice House 7" });
    expect(ghost.exact_match).toBe(false);
    expect(ghost.notes.join()).toContain("partial");
    expect((await searchRestaurants(user, { query: "chicken biryani" })).exact_match).toBe(false);
  });
  it("explains dishes hidden for safety", async () => {
    const { user } = await newUser({ allergens: ["shellfish"], city: "Chennai" });
    const r = await searchRestaurants(user, { query: "prawn curry" });
    expect(r.hidden_for_safety[0]).toMatchObject({ dish: "Prawn Curry", reasons: ["contains shellfish"] });
    expect(r.restaurants).toEqual([]);
  });
  it("matches plurals and cuisine words", async () => {
    const { user } = await newUser();
    expect((await searchRestaurants(user, { query: "desserts" })).exact_match).toBe(true);
    expect((await searchRestaurants(user, { query: "a dessert" })).exact_match).toBe(true);
  });
});

describe("auth", () => {
  const input = signupSchema.parse({ email: "A@Example.com", password: "correct horse", name: "A", diet: "vegetarian", city: "bangalore" });
  it("signs up, logs in, and rejects wrong or duplicate credentials", async () => {
    const user = await signup(input);
    expect(user).toMatchObject({ email: "a@example.com", diet: "veg", city: "Bengaluru" });
    expect(user).not.toHaveProperty("password_hash");
    expect((await login({ email: "a@example.com", password: "correct horse" })).id).toBe(user.id);
    await expect(login({ email: "a@example.com", password: "wrong" })).rejects.toMatchObject({ status: 401 });
    await expect(login({ email: "nobody@example.com", password: "wrong" })).rejects.toMatchObject({ status: 401 });
    await expect(signup(input)).rejects.toMatchObject({ code: "email_taken" });
  });
  it("rate limits", async () => {
    await rateLimit("k", 2, 60);
    await rateLimit("k", 2, 60);
    await expect(rateLimit("k", 2, 60)).rejects.toMatchObject({ status: 429 });
  });
});
