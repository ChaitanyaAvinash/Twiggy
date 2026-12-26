import { issueToken, rateLimit, SESSION_DAYS, signup, signupSchema } from "@/lib/commerce/auth";
import { body, clientIp, route, setSession } from "@/lib/http";

export const POST = route(async (req) => {
  await rateLimit(`signup:${clientIp(req)}`, 20, 3600);
  const user = await signup(await body(req, signupSchema));
  await setSession(await issueToken(user.id, "session", SESSION_DAYS * 86_400_000));
  return { user };
});
