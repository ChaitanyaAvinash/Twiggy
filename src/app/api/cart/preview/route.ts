import { previewOrder } from "@/lib/commerce/cart";
import { requireUser, route } from "@/lib/http";

export const POST = route(async (req) => previewOrder(await requireUser(req)));
