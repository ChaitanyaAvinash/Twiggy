import { trackOrder } from "@/lib/commerce/orders";
import { requireUser, route } from "@/lib/http";

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, { params }) =>
  trackOrder(await requireUser(req), (await params).id),
);
