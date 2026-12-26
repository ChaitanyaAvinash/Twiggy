import { z } from "zod";
import { ORDER_FLOW } from "../commerce/types";

const dish = z.object({
  id: z.string(), name: z.string(), price: z.number(), veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(), spice_level: z.number(), allergens: z.array(z.string()),
  rating: z.number(), eta_minutes: z.number(),
});
const restaurant = z.object({
  id: z.string(), name: z.string(), cuisine: z.string(), city: z.string(), about: z.string(), rating: z.number(),
  price_band: z.number(), is_open: z.boolean(), open_hours: z.string(), distance_km: z.number(),
});
const ref = z.object({ id: z.string(), name: z.string() });

export const searchOutput = {
  city: z.string(),
  exact_match: z.boolean(),
  total_restaurants: z.number(),
  restaurants: z.array(
    restaurant.extend({ delivery_eta_minutes: z.number(), matching_dish_count: z.number(), lowest_price: z.number(), matching_dishes: z.array(dish) }),
  ),
  hidden_for_safety: z.array(z.object({ dish: z.string(), reasons: z.array(z.string()) })),
  notes: z.array(z.string()),
};

export const menuOutput = {
  restaurant,
  can_order: z.boolean(),
  dishes: z.array(dish.extend({ allowed_for_you: z.boolean(), blocked_reasons: z.array(z.string()) })),
};

export const cartOutput = {
  restaurant: ref.nullable(),
  items: z.array(
    z.object({
      dish_id: z.string(), name: z.string(), quantity: z.number(), unit_price: z.number(), line_total: z.number(),
      veg_type: z.string(), spice_level: z.number(), allergens: z.array(z.string()),
    }),
  ),
  item_count: z.number(),
  total: z.number(),
  eta_minutes: z.number(),
  also_avoiding: z.array(z.string()),
  warnings: z.array(z.string()),
};

export const previewOutput = {
  confirmation_id: z.string(),
  expires_at: z.string(),
  cart: z.object(cartOutput),
  delivery_address: z.string(),
  requires_second_confirmation: z.boolean(),
  second_confirmation_reasons: z.array(z.string()),
  next_step: z.string(),
};

export const orderOutput = {
  order_id: z.string(),
  status: z.enum([...ORDER_FLOW, "CANCELLED"]),
  restaurant: ref,
  items: z.array(z.object({ dish_id: z.string(), name: z.string(), quantity: z.number(), unit_price: z.number() })),
  total: z.number(),
  delivery_address: z.string(),
  eta_minutes: z.number(),
  can_cancel: z.boolean(),
  timeline: z.array(z.object({ status: z.string(), at: z.string() })),
};
