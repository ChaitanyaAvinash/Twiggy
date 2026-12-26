import { z } from "zod";
import { listOrders, placeOrder } from "@/lib/commerce/orders";
import { body, requireUser, route } from "@/lib/http";

export const GET = route(async (req) => ({ orders: await listOrders(await requireUser(req)) }));
export const POST = route(async (req) => {
  const user = await requireUser(req);
  return placeOrder(user, (await body(req, z.object({ confirmation_id: z.string().max(80) }))).confirmation_id);
});
