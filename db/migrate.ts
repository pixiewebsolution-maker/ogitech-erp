// Forward-only SQL migration runner. Runs db/migrations/*.sql in filename order as app_owner,
// each file in its own transaction, recording checksums so edited history is detected.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { loadEnv, need } from "./env";

loadEnv();

export async function migrate(connectionString = need("DATABASE_OWNER_URL")) {
  const c = new pg.Client({ connectionString });
  await c.connect();
  try {
    await c.query(`create table if not exists schema_migrations (
      name text primary key, checksum text not null, applied_at timestamptz not null default now())`);
    const dir = join(process.cwd(), "db", "migrations");
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    const done = new Map((await c.query("select name, checksum from schema_migrations")).rows.map((r) => [r.name, r.checksum]));
    let applied = 0;
    for (const f of files) {
      const sql = readFileSync(join(dir, f), "utf8");
      const sum = createHash("sha256").update(sql).digest("hex");
      if (done.has(f)) {
        if (done.get(f) !== sum) throw new Error(`Migration ${f} was modified after being applied. Add a new migration instead.`);
        continue;
      }
      await c.query("begin");
      try {
        await c.query(sql);
        await c.query("insert into schema_migrations (name, checksum) values ($1, $2)", [f, sum]);
        await c.query("commit");
        console.log(`applied ${f}`);
        applied++;
      } catch (e) {
        await c.query("rollback");
        throw new Error(`Migration ${f} failed: ${(e as Error).message}`);
      }
    }
    console.log(applied ? `${applied} migration(s) applied.` : "Database is up to date.");
  } finally {
    await c.end();
  }
}

if (process.argv[1] && process.argv[1].split("\\").join("/").endsWith("db/migrate.ts")) {
  migrate().catch((e) => { console.error(e.message); process.exit(1); });
}
