import { issueToken, login, loginSchema, rateLimit, SESSION_DAYS } from "@/lib/commerce/auth";
import { body, clientIp, route, setSession } from "@/lib/http";

export const POST = route(async (req) => {
  const input = await body(req, loginSchema);
  await rateLimit(`login:${clientIp(req)}:${input.email}`, 10, 600);
  const user = await login(input);
  await setSession(await issueToken(user.id, "session", SESSION_DAYS * 86_400_000));
  return { user };
});
