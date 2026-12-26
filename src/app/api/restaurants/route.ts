import { z } from "zod";
import { searchRestaurants } from "@/lib/commerce/catalog";
import { requireUser, route } from "@/lib/http";

const flag = z.enum(["true", "false"]).transform((v) => v === "true");
const filters = z
  .object({
    query: z.string().max(100), cuisine: z.string().max(40), veg_only: flag, jain_only: flag, include_closed: flag,
    max_price: z.coerce.number().int().positive(), min_rating: z.coerce.number().min(0).max(5),
    max_eta_minutes: z.coerce.number().positive(), min_spice: z.coerce.number(), max_spice: z.coerce.number(),
    exclude_allergens: z.string().transform((s) => s.split(",")),
    sort_by: z.enum(["relevance", "rating", "eta", "price"]), limit: z.coerce.number().int().min(1).max(50),
  })
  .partial();

export const GET = route(async (req) => {
  const user = await requireUser(req);
  return searchRestaurants(user, filters.parse(Object.fromEntries(new URL(req.url).searchParams)));
});
