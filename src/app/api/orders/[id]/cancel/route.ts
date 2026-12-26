import { cancelOrder } from "@/lib/commerce/orders";
import { requireUser, route } from "@/lib/http";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) =>
  cancelOrder(await requireUser(req), (await params).id),
);
