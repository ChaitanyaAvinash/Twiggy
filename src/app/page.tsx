import { AuthForm } from "@/components/auth-form";
import { Shop } from "@/components/shop";
import { userForToken } from "@/lib/commerce/auth";
import { sessionToken } from "@/lib/http";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await userForToken(await sessionToken(), ["session"]);
  return user ? <Shop key={user.id} initialUser={user} /> : <AuthForm />;
}
