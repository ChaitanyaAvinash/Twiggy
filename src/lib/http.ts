import { cookies } from "next/headers";
import { z } from "zod";
import { SESSION_DAYS, userForToken } from "./commerce/auth";
import { CommerceError, type User } from "./commerce/types";

const COOKIE = "twiggy_session";

export function bearer(req: Request) {
  return req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
}

export async function sessionToken() {
  return (await cookies()).get(COOKIE)?.value;
}

export async function setSession(token: string | null) {
  (await cookies()).set(COOKIE, token ?? "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES,
    path: "/",
    maxAge: token ? SESSION_DAYS * 86_400 : 0,
  });
}

/** REST callers may use the web session cookie or an MCP bearer token. */
export async function requireUser(req: Request): Promise<User> {
  const user = (await userForToken(bearer(req), ["mcp"])) ?? (await userForToken(await sessionToken(), ["session"]));
  if (!user) throw new CommerceError("unauthorized", "Log in or send a valid bearer token.", {}, 401);
  return user;
}

export async function body<S extends z.ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  const json = await req.json().catch(() => {
    throw new CommerceError("bad_json", "The request body must be JSON.", {}, 400);
  });
  return schema.parse(json);
}

export function clientIp(req: Request) {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

/** Wraps a route handler so that expected refusals become clean JSON and the rest stay private. */
export function route<C>(fn: (req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      const out = await fn(req, ctx);
      return out instanceof Response ? out : Response.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof CommerceError)
        return Response.json({ error: { code: e.code, message: e.message, ...e.details } }, { status: e.status });
      if (e instanceof z.ZodError)
        return Response.json({ error: { code: "invalid_input", message: z.prettifyError(e) } }, { status: 400 });
      console.error(e);
      return Response.json({ error: { code: "internal", message: "Something went wrong." } }, { status: 500 });
    }
  };
}
