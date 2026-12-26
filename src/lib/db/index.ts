import restaurants from "../../../data/restaurants.json";
import dishes from "../../../data/dishes.json";
import { SCHEMA } from "./schema";

export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
}

/**
 * Always encrypted, except to this machine. Certificates are verified, with one exception: Supabase
 * signs with its own CA, so its hosts are only verified if DATABASE_CA holds that certificate.
 */
function tls(url: string) {
  const host = new URL(url).hostname;
  if (host === "localhost" || host === "127.0.0.1") return undefined;
  const ca = process.env.DATABASE_CA?.replaceAll("\\n", "\n");
  return { ca, rejectUnauthorized: !!ca || !/\.supabase\.(com|co)$/.test(host) };
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url, max: 5, ssl: tls(url) });
    pool.on("error", (e) => console.error("Idle database connection failed:", e.message));
    return {
      query: async <T>(sql: string, params?: unknown[]) => (await pool.query(sql, params)).rows as T[],
      exec: async (sql) => void (await pool.query(sql)),
      async tx(fn) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const out = await fn({
            query: async <T>(sql: string, params?: unknown[]) => (await client.query(sql, params)).rows as T[],
          });
          await client.query("COMMIT");
          return out;
        } catch (e) {
          await client.query("ROLLBACK");
          throw e;
        } finally {
          client.release();
        }
      },
    };
  }
  if (process.env.VERCEL) throw new Error("DATABASE_URL is required in production");
  const { PGlite } = await import("@electric-sql/pglite");
  const { mkdirSync } = await import("node:fs");
  const dir = process.env.PGLITE_DIR ?? ".data/pg";
  if (!dir.includes("://")) mkdirSync(dir, { recursive: true });
  const pg = await PGlite.create(dir);
  return {
    query: async <T>(sql: string, params?: unknown[]) => (await pg.query<T>(sql, params)).rows,
    exec: async (sql) => void (await pg.exec(sql)),
    tx: (fn) =>
      pg.transaction((t) =>
        fn({ query: async <T>(sql: string, params?: unknown[]) => (await t.query<T>(sql, params)).rows }),
      ),
  };
}

async function init(): Promise<Db> {
  const db = await connect();
  const ready = await db.query<{ t: string | null }>("SELECT to_regclass('rate_limits')::text AS t");
  if (!ready[0]?.t) await db.exec(`BEGIN; SELECT pg_advisory_xact_lock(7421); ${SCHEMA} COMMIT;`);
  const seeded = await db.query("SELECT 1 FROM dishes LIMIT 1");
  if (!seeded.length) await seed(db);
  return db;
}

/** Upserts the dataset, keeping its ids. Safe to run repeatedly. */
export async function seed(db: Db) {
  await db.tx(async (q) => {
    await q.query(
      `INSERT INTO restaurants SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(id text, name text, city text,
         cuisine text, description text, lat float8, lng float8, rating float8, open_hours text, is_open boolean, price_band int)
       ON CONFLICT (id) DO UPDATE SET is_open = excluded.is_open, description = excluded.description`,
      [JSON.stringify(restaurants)],
    );
    await q.query(
      `INSERT INTO dishes SELECT * FROM jsonb_to_recordset($1::jsonb) AS d(id text, restaurant_id text, name text,
         veg_type text, jain_friendly boolean, spice_level int, allergens jsonb, price int, prep_minutes int, rating float8)
       ON CONFLICT (id) DO UPDATE SET price = excluded.price, allergens = excluded.allergens`,
      [JSON.stringify(dishes)],
    );
  });
}

// Survives Next.js hot reloads, which would otherwise open PGlite twice.
const store = globalThis as unknown as { __twiggyDb?: Promise<Db> };
export function getDb(): Promise<Db> {
  store.__twiggyDb ??= init().catch((e) => {
    store.__twiggyDb = undefined;
    throw e;
  });
  return store.__twiggyDb;
}
