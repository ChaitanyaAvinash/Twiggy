import { randomBytes } from "node:crypto";
import { getDb, type Queryable } from "../db";
import {
  assertOrderable, cartEta, cartHash, cartTotal, cartView, clearCart, createConfirmation, loadCart, stepUpReasons,
} from "./cart";
import { safeLabel } from "./guardrails";
import { CommerceError, ORDER_FLOW, type OrderStatus, type User } from "./types";

interface OrderRow {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  total: number;
  address: string;
  eta_minutes: number;
  status: OrderStatus;
  placed_at: Date;
}
interface ConfirmationRow {
  cart_hash: string;
  stage: number;
  order_id: string | null;
  expires_at: Date;
  used_at: Date | null;
}

const stageMs = () => Number(process.env.ORDER_STAGE_SECONDS ?? 20) * 1000;

/**
 * The simulator. Status is a pure function of time since the order was placed, so it needs no
 * worker process, gives the same answer on every serverless instance, and can be tested exactly.
 */
export function simulatedStatus(placedAt: number, now: number, perStage: number) {
  const step = Math.min(ORDER_FLOW.length - 1, Math.max(0, Math.floor((now - placedAt) / perStage)));
  return ORDER_FLOW.slice(0, step + 1).map((status, i) => ({ status, at: new Date(placedAt + i * perStage) }));
}

const ORDER_SELECT = `SELECT o.id, o.restaurant_id, r.name AS restaurant_name, o.total, o.address, o.eta_minutes, o.status, o.placed_at
  FROM orders o JOIN restaurants r ON r.id = o.restaurant_id`;

/** Applies any transitions that are due. The caller must hold the row lock. */
async function advance(q: Queryable, order: OrderRow): Promise<OrderRow> {
  if (order.status === "CANCELLED" || order.status === "DELIVERED") return order;
  const events = simulatedStatus(order.placed_at.getTime(), Date.now(), stageMs());
  const status = events.at(-1)!.status;
  if (status === order.status) return order;
  for (const e of events)
    await q.query("INSERT INTO order_events (order_id, status, at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [order.id, e.status, e.at]);
  await q.query("UPDATE orders SET status = $2 WHERE id = $1", [order.id, status]);
  return { ...order, status };
}

async function orderView(q: Queryable, o: OrderRow) {
  const items = await q.query<{ dish_id: string; name: string; quantity: number; unit_price: number }>(
    "SELECT dish_id, name, quantity, unit_price FROM order_items WHERE order_id = $1 ORDER BY dish_id", [o.id]);
  const events = await q.query<{ status: OrderStatus; at: Date }>(
    "SELECT status, at FROM order_events WHERE order_id = $1 ORDER BY at", [o.id]);
  return {
    order_id: o.id,
    status: o.status,
    restaurant: { id: o.restaurant_id, name: safeLabel(o.restaurant_name) },
    items,
    total: o.total,
    delivery_address: o.address,
    eta_minutes: o.eta_minutes,
    can_cancel: o.status === "PLACED" || o.status === "ACCEPTED",
    timeline: events.map((e) => ({ status: e.status, at: new Date(e.at).toISOString() })),
  };
}
export type OrderView = Awaited<ReturnType<typeof orderView>>;

/**
 * The only path that creates an order. Validating the confirmation, consuming it, re-checking
 * every guardrail and inserting the order all happen in one transaction under the cart lock.
 */
export async function placeOrder(user: User, confirmationId: string): Promise<OrderView> {
  const db = await getDb();
  const result = await db.tx(async (q) => {
    const cart = await loadCart(q, user.id, true);
    const [c] = await q.query<ConfirmationRow>(
      "SELECT cart_hash, stage, order_id, expires_at, used_at FROM confirmations WHERE id = $1 AND user_id = $2 FOR UPDATE",
      [confirmationId, user.id],
    );
    if (!c) throw new CommerceError("invalid_confirmation", "This confirmation id is not valid. Call preview_order first.", {}, 400);
    if (c.used_at)
      throw new CommerceError("confirmation_used", "This confirmation id was already used.", c.order_id ? { order_id: c.order_id } : {});
    if (c.expires_at.getTime() <= Date.now())
      throw new CommerceError("confirmation_expired", "This confirmation id has expired. Call preview_order again.");
    if (c.cart_hash !== cartHash(cart, user))
      throw new CommerceError("cart_changed", "The cart or address changed after the preview. Call preview_order again.");
    assertOrderable(cart, user);

    const total = cartTotal(cart);
    const reasons = stepUpReasons(total, user);
    if (reasons.length && c.stage === 1) {
      await q.query("UPDATE confirmations SET used_at = now() WHERE id = $1", [confirmationId]);
      const second = await createConfirmation(q, user, cart, 2);
      // Returned, not thrown: throwing would roll back the new confirmation.
      return new CommerceError(
        "second_confirmation_required",
        `Order NOT placed: ${reasons.join(" and ")}. Tell the user, ask again, and only after a fresh yes call place_order with the new confirmation id.`,
        { ...second, total, reasons, cart: cartView(cart, user) },
      );
    }

    const id = `TWG-${randomBytes(5).toString("hex").toUpperCase()}`;
    const now = new Date();
    await q.query(
      `INSERT INTO orders (id, user_id, restaurant_id, confirmation_id, total, address, eta_minutes, status, placed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'PLACED',$8)`,
      [id, user.id, cart.restaurant!.id, confirmationId, total, user.address, cartEta(cart, user), now],
    );
    for (const i of cart.items)
      await q.query("INSERT INTO order_items (order_id, dish_id, name, quantity, unit_price) VALUES ($1,$2,$3,$4,$5)", [
        id, i.id, safeLabel(i.name), i.quantity, i.price,
      ]);
    await q.query("INSERT INTO order_events (order_id, status, at) VALUES ($1,'PLACED',$2)", [id, now]);
    await q.query("UPDATE confirmations SET used_at = $2, order_id = $3 WHERE id = $1", [confirmationId, now, id]);
    await clearCart(q, user.id);
    const [order] = await q.query<OrderRow>(`${ORDER_SELECT} WHERE o.id = $1`, [id]);
    return orderView(q, order!);
  });
  if (result instanceof CommerceError) throw result;
  return result;
}

/** Without an id, uses the user's latest order. */
async function lockOrder(q: Queryable, user: User, orderId?: string): Promise<OrderRow> {
  const [order] = await q.query<OrderRow>(
    `${ORDER_SELECT} WHERE o.user_id = $1 AND ($2::text IS NULL OR o.id = $2) ORDER BY o.placed_at DESC LIMIT 1 FOR UPDATE OF o`,
    [user.id, orderId?.trim() || null],
  );
  if (!order) throw new CommerceError("order_not_found", orderId ? "You have no order with that id." : "You have no orders yet.", {}, 404);
  return advance(q, order);
}

export async function trackOrder(user: User, orderId?: string) {
  const db = await getDb();
  return db.tx(async (q) => orderView(q, await lockOrder(q, user, orderId)));
}

export async function cancelOrder(user: User, orderId: string) {
  const db = await getDb();
  const result = await db.tx(async (q) => {
    const order = await lockOrder(q, user, orderId);
    // Returned, not thrown, so that transitions applied by lockOrder are kept.
    if (order.status !== "PLACED" && order.status !== "ACCEPTED")
      return new CommerceError("cannot_cancel", `This order is ${order.status} and can no longer be cancelled.`, { status: order.status });
    await q.query("UPDATE orders SET status = 'CANCELLED' WHERE id = $1", [order.id]);
    await q.query("INSERT INTO order_events (order_id, status, at) VALUES ($1,'CANCELLED',now())", [order.id]);
    return orderView(q, { ...order, status: "CANCELLED" });
  });
  if (result instanceof CommerceError) throw result;
  return result;
}

export async function listOrders(user: User, limit = 10) {
  const db = await getDb();
  const ids = await db.query<{ id: string }>(
    "SELECT id FROM orders WHERE user_id = $1 ORDER BY placed_at DESC LIMIT $2", [user.id, limit]);
  return Promise.all(ids.map((o) => trackOrder(user, o.id)));
}

/** G2: dishes this user orders most, from past orders that were not cancelled. */
export async function usualDishes(user: User) {
  const db = await getDb();
  const rows = await db.query<{ dish_id: string; dish: string; restaurant: string; restaurant_id: string; is_open: boolean; times: number }>(
    `SELECT i.dish_id, i.name AS dish, r.name AS restaurant, r.id AS restaurant_id, r.is_open, count(*)::int AS times
     FROM orders o JOIN order_items i ON i.order_id = o.id JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.user_id = $1 AND o.status <> 'CANCELLED' AND r.city = $2
     GROUP BY 1,2,3,4,5 ORDER BY times DESC, max(o.placed_at) DESC LIMIT 5`,
    [user.id, user.city],
  );
  return rows.map((r) => ({ ...r, dish: safeLabel(r.dish), restaurant: safeLabel(r.restaurant) }));
}
