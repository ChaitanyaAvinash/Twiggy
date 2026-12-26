import { getDb, seed } from "../src/lib/db";

const db = await getDb();
await seed(db);
console.log("Seeded:", (await db.query("SELECT (SELECT count(*)::int FROM restaurants) AS restaurants, (SELECT count(*)::int FROM dishes) AS dishes"))[0]);
process.exit(0);
