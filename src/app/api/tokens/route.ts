import { z } from "zod";
import { issueToken, listMcpTokens, revokeMcpToken } from "@/lib/commerce/auth";
import { body, requireUser, route } from "@/lib/http";

export const GET = route(async (req) => ({ tokens: await listMcpTokens((await requireUser(req)).id) }));
export const POST = route(async (req) => {
  const user = await requireUser(req);
  const { label } = await body(req, z.object({ label: z.string().trim().max(60).default("MCP client") }));
  return { token: await issueToken(user.id, "mcp", 90 * 86_400_000, label) };
});
export const DELETE = route(async (req) => {
  const user = await requireUser(req);
  await revokeMcpToken(user.id, (await body(req, z.object({ id: z.string() }))).id);
});
