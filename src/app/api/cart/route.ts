import { z } from "zod";
import { addToCart, viewCart } from "@/lib/commerce/cart";
import { MAX_QUANTITY } from "@/lib/commerce/types";
import { body, requireUser, route } from "@/lib/http";

const item = z.object({
  dish_id: z.string().max(80),
  quantity: z.number().int().min(0).max(MAX_QUANTITY).optional(),
  mode: z.enum(["add", "set"]).optional(),
  replace_cart: z.boolean().optional(),
  avoid_allergens: z.array(z.string().max(40)).max(20).optional(),
});

export const GET = route(async (req) => viewCart(await requireUser(req)));
export const POST = route(async (req) => addToCart(await requireUser(req), await body(req, item)));
