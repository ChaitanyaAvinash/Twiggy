import { getDb } from "@/lib/db";
import { modelInfo } from "@/lib/genie/model";
import { route } from "@/lib/http";

export const dynamic = "force-dynamic";
export const GET = route(async () => {
  const db = await getDb();
  const [row] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM dishes");
  return { ok: true, dishes: row!.n, model: modelInfo()?.label ?? null };
});
