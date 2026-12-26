import { createEvalUser, issueToken, profileSchema, rateLimit } from "@/lib/commerce/auth";
import { CommerceError } from "@/lib/commerce/types";
import { body, clientIp, route } from "@/lib/http";

/** Public by contract: makes a fresh, isolated user with no login and returns its MCP token. */
export const POST = route(async (req) => {
  if (process.env.EVAL_TOKENS === "off") throw new CommerceError("not_found", "Not found.", {}, 404);
  const profile = await body(req, profileSchema);
  await rateLimit(`eval:${clientIp(req)}`, 300, 3600);
  const user = await createEvalUser(profile);
  return { token: await issueToken(user.id, "mcp", 24 * 3_600_000, "eval") };
});
