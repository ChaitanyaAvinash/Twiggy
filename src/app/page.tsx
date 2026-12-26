import { AuthForm } from "@/components/auth-form";
import { Genie } from "@/components/genie";
import { userForToken } from "@/lib/commerce/auth";
import { sessionToken } from "@/lib/http";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await userForToken(await sessionToken(), ["session"]);
  return user ? <Genie key={user.id} initialUser={user} /> : <AuthForm />;
}
