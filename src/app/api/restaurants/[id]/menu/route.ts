import { getMenu } from "@/lib/commerce/catalog";
import { requireUser, route } from "@/lib/http";

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, { params }) =>
  getMenu(await requireUser(req), (await params).id),
);
