import { createHash, randomBytes } from "node:crypto";
import { getDb, type Queryable } from "../db";
import { travelMinutes } from "./geo";
import { dishConflicts, normalizeAllergens, safeLabel, unverifiableAllergens } from "./guardrails";
import {
  CommerceError, CONFIRMATION_TTL_MS, HIGH_VALUE_LIMIT, MAX_QUANTITY, type Dish, type Restaurant, type User,
} from "./types";

export interface CartState {
  restaurant: Restaurant | null;
  avoid: string[];
  items: (Dish & { quantity: number })[];
}

/** Locks the cart row so that edits, previews and orders by one user run one after another. */
export async function loadCart(q: Queryable, userId: string, lock = false): Promise<CartState> {
  if (lock) await q.query("INSERT INTO carts (user_id) VALUES ($1) ON CONFLICT DO NOTHING", [userId]);
  const [cart] = await q.query<{ restaurant_id: string | null; avoid_allergens: string[] }>(
    `SELECT restaurant_id, avoid_allergens FROM carts WHERE user_id = $1 ${lock ? "FOR UPDATE" : ""}`,
    [userId],
  );
  if (!cart?.restaurant_id) return { restaurant: null, avoid: cart?.avoid_allergens ?? [], items: [] };
  const [restaurant] = await q.query<Restaurant>("SELECT * FROM restaurants WHERE id = $1", [cart.restaurant_id]);
  const items = await q.query<Dish & { quantity: number }>(
    "SELECT d.*, c.quantity FROM cart_items c JOIN dishes d ON d.id = c.dish_id WHERE c.user_id = $1 ORDER BY d.id",
    [userId],
  );
  return { restaurant: restaurant!, avoid: cart.avoid_allergens, items };
}

export async function clearCart(q: Queryable, userId: string) {
  await q.query("DELETE FROM cart_items WHERE user_id = $1", [userId]);
  await q.query("UPDATE carts SET restaurant_id = NULL, avoid_allergens = '[]' WHERE user_id = $1", [userId]);
}

export function cartTotal(cart: CartState) {
  return cart.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
}

export function cartEta(cart: CartState, user: User) {
  return cart.restaurant && cart.items.length
    ? Math.max(...cart.items.map((i) => i.prep_minutes)) + travelMinutes(cart.restaurant, user)
    : 0;
}

export function cartView(cart: CartState, user: User) {
  const total = cartTotal(cart);
  const unverifiable = unverifiableAllergens([...new Set([...user.allergens, ...cart.avoid])]);
  const warnings: string[] = [];
  if (user.budget !== null && total > user.budget) warnings.push(`Total ₹${total} is over the user's usual budget of ₹${user.budget}.`);
  if (total > HIGH_VALUE_LIMIT) warnings.push(`Total is above ₹${HIGH_VALUE_LIMIT}, so it needs a second confirmation.`);
  if (unverifiable.length && cart.items.length)
    warnings.push(`Our menus do not label ${unverifiable.join(", ")}. Tell the user this could not be fully checked.`);
  return {
    restaurant: cart.restaurant ? { id: cart.restaurant.id, name: safeLabel(cart.restaurant.name) } : null,
    items: cart.items.map((i) => ({
      dish_id: i.id,
      name: safeLabel(i.name),
      quantity: i.quantity,
      unit_price: i.price,
      line_total: i.price * i.quantity,
      veg_type: i.veg_type,
      spice_level: i.spice_level,
      allergens: i.allergens,
    })),
    item_count: cart.items.reduce((n, i) => n + i.quantity, 0),
    total,
    eta_minutes: cartEta(cart, user),
    also_avoiding: cart.avoid,
    warnings,
  };
}

export async function viewCart(user: User) {
  return cartView(await loadCart(await getDb(), user.id), user);
}

export interface AddInput {
  dish_id: string;
  quantity?: number;
  mode?: "add" | "set";
  replace_cart?: boolean;
  avoid_allergens?: string[];
  /** The limit the user stated for this order. An addition that would pass it is refused. */
  max_total?: number;
}

export async function addToCart(user: User, input: AddInput) {
  const db = await getDb();
  const mode = input.mode ?? "add";
  const quantity = input.quantity ?? 1;
  return db.tx(async (q) => {
    const cart = await loadCart(q, user.id, true);
    const [dish] = await q.query<Dish>("SELECT * FROM dishes WHERE id = $1", [input.dish_id.trim().toUpperCase()]);
    if (!dish) throw new CommerceError("dish_not_found", `No dish has the id ${safeLabel(input.dish_id)}.`, {}, 404);

    // Removal is always allowed, even for a dish that is no longer orderable.
    if (quantity === 0) {
      if (mode === "add") throw new CommerceError("bad_quantity", 'Use mode "set" with quantity 0 to remove a dish.', {}, 400);
      await q.query("DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2", [user.id, dish.id]);
      if (cart.items.every((i) => i.id === dish.id)) await clearCart(q, user.id);
      return cartView(await loadCart(q, user.id), user);
    }

    // Constraints voiced in conversation can only tighten the profile, and stick to the cart.
    const avoid = normalizeAllergens([...(input.replace_cart ? [] : cart.avoid), ...(input.avoid_allergens ?? [])]);
    const conflicts = dishConflicts(dish, user, avoid);
    if (conflicts.length)
      throw new CommerceError("blocked_for_safety", `${safeLabel(dish.name)} was not added: ${conflicts.join("; ")}. This cannot be overridden.`, {
        dish_id: dish.id,
        reasons: conflicts,
      });

    const [restaurant] = await q.query<Restaurant>("SELECT * FROM restaurants WHERE id = $1", [dish.restaurant_id]);
    assertCanServe(restaurant!, user);

    if (cart.restaurant && cart.restaurant.id !== dish.restaurant_id && cart.items.length && !input.replace_cart)
      throw new CommerceError(
        "different_restaurant",
        `The cart has dishes from ${safeLabel(cart.restaurant.name)}. An order comes from one restaurant. Ask the user, then retry with replace_cart: true to start over.`,
      );
    const keep = !input.replace_cart && cart.restaurant?.id === dish.restaurant_id;
    if (!keep) await clearCart(q, user.id);

    const current = keep ? (cart.items.find((i) => i.id === dish.id)?.quantity ?? 0) : 0;
    const next = mode === "set" ? quantity : current + quantity;
    if (next > MAX_QUANTITY) throw new CommerceError("bad_quantity", `At most ${MAX_QUANTITY} of one dish per order.`, {}, 400);
    await q.query("UPDATE carts SET restaurant_id = $2, avoid_allergens = $3::jsonb WHERE user_id = $1", [
      user.id, dish.restaurant_id, JSON.stringify(avoid),
    ]);
    await q.query(
      `INSERT INTO cart_items (user_id, dish_id, quantity) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, dish_id) DO UPDATE SET quantity = excluded.quantity`,
      [user.id, dish.id, next],
    );
    const updated = await loadCart(q, user.id);
    // Lowering a quantity is always fine, even if the cart stays over the limit. Throwing undoes the change.
    if (next > current) assertWithin(cartTotal(updated), input.max_total, "Not added. ");
    return cartView(updated, user);
  });
}

function assertWithin(total: number, max: number | undefined, prefix = "") {
  if (max !== undefined && total > max)
    throw new CommerceError("over_limit", `${prefix}The total ₹${total} is over the ₹${max} limit the user gave for this order.`, {
      total, max_total: max,
    });
}

function assertCanServe(r: Restaurant, user: User) {
  if (!r.is_open) throw new CommerceError("restaurant_closed", `${safeLabel(r.name)} is closed and cannot take orders.`);
  if (r.city !== user.city)
    throw new CommerceError("out_of_area", `${safeLabel(r.name)} is in ${r.city} and does not deliver to ${user.city}.`);
}

/** Runs every rule again. Profile, menu or opening status may have changed since a dish was added. */
export function assertOrderable(cart: CartState, user: User) {
  if (!cart.restaurant || !cart.items.length) throw new CommerceError("cart_empty", "The cart is empty.");
  assertCanServe(cart.restaurant, user);
  const blocked = cart.items
    .map((i) => ({ dish_id: i.id, name: safeLabel(i.name), reasons: dishConflicts(i, user, cart.avoid) }))
    .filter((i) => i.reasons.length);
  if (blocked.length)
    throw new CommerceError("blocked_for_safety", "The cart has dishes this user must not have. Remove them first.", { blocked });
}

export function cartHash(cart: CartState, user: User) {
  const content = [cart.restaurant?.id, user.address, user.lat, user.lng, cart.avoid, cart.items.map((i) => [i.id, i.quantity, i.price])];
  return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

export function stepUpReasons(total: number, user: User): string[] {
  const reasons: string[] = [];
  if (total > HIGH_VALUE_LIMIT) reasons.push(`the total ₹${total} is above ₹${HIGH_VALUE_LIMIT}`);
  if (user.budget !== null && total > user.budget) reasons.push(`the total ₹${total} is above the usual budget of ₹${user.budget}`);
  return reasons;
}

export async function createConfirmation(q: Queryable, user: User, cart: CartState, stage: 1 | 2) {
  const id = `conf_${randomBytes(18).toString("base64url")}`;
  const now = Date.now();
  const expires = new Date(now + CONFIRMATION_TTL_MS);
  const total = cartTotal(cart);
  await q.query(
    `INSERT INTO confirmations (id, user_id, cart_hash, total, stage, reasons, created_at, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)`,
    [id, user.id, cartHash(cart, user), total, stage, JSON.stringify(stepUpReasons(total, user)), new Date(now), expires],
  );
  return { confirmation_id: id, expires_at: expires.toISOString() };
}

export async function previewOrder(user: User, maxTotal?: number) {
  const db = await getDb();
  return db.tx(async (q) => {
    const cart = await loadCart(q, user.id, true);
    assertOrderable(cart, user);
    const total = cartTotal(cart);
    assertWithin(total, maxTotal);
    const confirmation = await createConfirmation(q, user, cart, 1);
    const reasons = stepUpReasons(total, user);
    return {
      ...confirmation,
      cart: cartView(cart, user),
      delivery_address: user.address,
      requires_second_confirmation: reasons.length > 0,
      second_confirmation_reasons: reasons,
      next_step: "Show this preview to the user. Call place_order only after they clearly say yes.",
    };
  });
}
