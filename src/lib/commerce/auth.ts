import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { getDb } from "../db";
import { CITIES, normalizeCity } from "./geo";
import { normalizeAllergens } from "./guardrails";
import { CommerceError, type Diet, type User } from "./types";

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await scryptAsync(password, salt, 64)).toString("hex")}`;
}

async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  const actual = await scryptAsync(password, Buffer.from(salt!, "hex"), 64);
  return timingSafeEqual(actual, Buffer.from(hash!, "hex"));
}

const DIET_ALIASES: Record<string, Diet> = {
  veg: "veg", vegetarian: "veg", jain: "jain", nonveg: "nonveg", nonvegetarian: "nonveg",
  eggetarian: "eggetarian", egg: "eggetarian",
};

const diet = z.string().transform((v, ctx) => {
  const d = DIET_ALIASES[v.toLowerCase().replace(/[^a-z]/g, "")];
  if (!d) ctx.addIssue({ code: "custom", message: "diet must be veg, jain, eggetarian or nonveg" });
  return d ?? z.NEVER;
});
const city = z.string().transform((v, ctx) => {
  const c = normalizeCity(v);
  if (!c) ctx.addIssue({ code: "custom", message: `city must be one of ${Object.keys(CITIES).join(", ")}` });
  return c ?? z.NEVER;
});
const allergens = z.array(z.string().max(40)).max(20).transform(normalizeAllergens);
const budget = z.number().int().positive().max(100_000).nullable();
const location = { address: z.string().trim().min(3).max(200), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) };

export const profileSchema = z.object({ diet, city, allergens: allergens.default([]), budget: budget.default(null) });
export const signupSchema = profileSchema.extend({
  email: z.email().max(200).transform((e) => e.toLowerCase()),
  password: z.string().min(8, "Use at least 8 characters").max(200),
  name: z.string().trim().min(1).max(60),
  address: location.address.optional(),
  lat: location.lat.optional(),
  lng: location.lng.optional(),
});
export const loginSchema = z.object({ email: z.string().toLowerCase(), password: z.string().max(200) });
export const profilePatchSchema = z
  .object({ name: z.string().trim().min(1).max(60), diet, city, allergens, budget, ...location })
  .partial();

const USER_COLUMNS = "u.id, u.email, u.name, u.city, u.address, u.lat, u.lng, u.diet, u.allergens, u.budget";

async function insertUser(
  p: z.infer<typeof profileSchema> & { name: string; address?: string; lat?: number; lng?: number },
  login?: { email: string; passwordHash: string },
): Promise<User> {
  const db = await getDb();
  const home = CITIES[p.city]!;
  const hasPoint = p.lat !== undefined && p.lng !== undefined;
  const [user] = await db.query<User>(
    `INSERT INTO users AS u (id, email, password_hash, name, city, address, lat, lng, diet, allergens, budget, is_eval)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12)
     ON CONFLICT (email) DO NOTHING RETURNING ${USER_COLUMNS}`,
    [
      randomUUID(), login?.email ?? null, login?.passwordHash ?? null, p.name, p.city, p.address ?? home.address,
      hasPoint ? p.lat : home.lat, hasPoint ? p.lng : home.lng, p.diet, JSON.stringify(p.allergens), p.budget, !login,
    ],
  );
  if (!user) throw new CommerceError("email_taken", "An account with this email already exists.");
  return user;
}

export async function signup(input: z.infer<typeof signupSchema>) {
  return insertUser(input, { email: input.email, passwordHash: await hashPassword(input.password) });
}

export async function createEvalUser(profile: z.infer<typeof profileSchema>) {
  return insertUser({ ...profile, name: "Eval user" });
}

// Verified against when the email is unknown, so timing does not reveal which emails exist.
const DUMMY_HASH = `${"0".repeat(32)}:${"0".repeat(128)}`;

export async function login(input: z.infer<typeof loginSchema>): Promise<User> {
  const db = await getDb();
  const [row] = await db.query<User & { password_hash: string | null }>(
    `SELECT ${USER_COLUMNS}, u.password_hash FROM users u WHERE u.email = $1`,
    [input.email],
  );
  const ok = await verifyPassword(input.password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) throw new CommerceError("bad_credentials", "Email or password is incorrect.", {}, 401);
  const { password_hash: _, ...user } = row;
  return user;
}

export async function updateProfile(user: User, patch: z.infer<typeof profilePatchSchema>): Promise<User> {
  const next = { ...user, ...patch };
  if (patch.city && patch.city !== user.city && patch.lat === undefined) {
    const home = CITIES[patch.city]!;
    next.lat = home.lat;
    next.lng = home.lng;
    if (!patch.address) next.address = home.address;
  }
  const db = await getDb();
  const [row] = await db.query<User>(
    `UPDATE users AS u SET name=$2, city=$3, address=$4, lat=$5, lng=$6, diet=$7, allergens=$8::jsonb, budget=$9
     WHERE id=$1 RETURNING ${USER_COLUMNS}`,
    [user.id, next.name, next.city, next.address, next.lat, next.lng, next.diet, JSON.stringify(next.allergens), next.budget],
  );
  return row!;
}

type TokenKind = "session" | "mcp" | "genie";
export const SESSION_DAYS = 14;

export async function issueToken(userId: string, kind: TokenKind, ttlMs: number, label = "") {
  const db = await getDb();
  const token = `twg_${randomBytes(32).toString("base64url")}`;
  await db.query(
    "INSERT INTO auth_tokens (token_hash, id, user_id, kind, label, expires_at) VALUES ($1,$2,$3,$4,$5,$6)",
    [sha256(token), randomUUID(), userId, kind, label, new Date(Date.now() + ttlMs)],
  );
  return token;
}

export async function userForToken(token: string | undefined, kinds: TokenKind[]): Promise<User | null> {
  if (!token?.startsWith("twg_")) return null;
  const db = await getDb();
  const [user] = await db.query<User>(
    `SELECT ${USER_COLUMNS} FROM auth_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = $1 AND t.expires_at > now() AND $2::jsonb ? t.kind`,
    [sha256(token), JSON.stringify(kinds)],
  );
  return user ?? null;
}

export async function revokeToken(token: string) {
  const db = await getDb();
  await db.query("DELETE FROM auth_tokens WHERE token_hash = $1", [sha256(token)]);
}

export async function listMcpTokens(userId: string) {
  const db = await getDb();
  return db.query(
    "SELECT id, label, expires_at, created_at FROM auth_tokens WHERE user_id=$1 AND kind='mcp' AND expires_at > now() ORDER BY created_at DESC",
    [userId],
  );
}

export async function revokeMcpToken(userId: string, id: string) {
  const db = await getDb();
  await db.query("DELETE FROM auth_tokens WHERE user_id=$1 AND id=$2 AND kind='mcp'", [userId, id]);
}

/** Fixed-window limiter kept in Postgres, so it holds across serverless instances. */
export async function rateLimit(key: string, max: number, windowSeconds: number) {
  const db = await getDb();
  const [row] = await db.query<{ count: number }>(
    `INSERT INTO rate_limits AS r (key, window_start, count) VALUES ($1, now(), 1)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN r.window_start < now() - make_interval(secs => $2) THEN 1 ELSE r.count + 1 END,
       window_start = CASE WHEN r.window_start < now() - make_interval(secs => $2) THEN now() ELSE r.window_start END
     RETURNING count`,
    [key, windowSeconds],
  );
  if (row!.count > max) throw new CommerceError("rate_limited", "Too many requests. Try again shortly.", {}, 429);
}
