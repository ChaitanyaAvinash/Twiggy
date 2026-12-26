import { revokeToken } from "@/lib/commerce/auth";
import { route, sessionToken, setSession } from "@/lib/http";

export const POST = route(async () => {
  const token = await sessionToken();
  if (token) await revokeToken(token);
  await setSession(null);
});
