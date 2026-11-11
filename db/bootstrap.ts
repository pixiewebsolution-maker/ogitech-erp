// One-time (idempotent) setup, run as the Postgres superuser:
// creates the database, the two application roles, extensions and default privileges.
//   app_owner  owns the schema; used ONLY for migrations, seeding and backups.
//   app_user   used by the running app; not owner, no BYPASSRLS, so RLS always applies.
import pg from "pg";
import { loadEnv, need } from "./env";

loadEnv();
const dbName = process.env.DB_NAME ?? "oagitech";
const ident = (s: string) => '"' + s.replace(/"/g, '""') + '"';

async function main() {
  const superUrl = need("DATABASE_SUPER_URL");
  const admin = new pg.Client({ connectionString: superUrl });
  await admin.connect();
  const exists = await admin.query("select 1 from pg_database where datname = $1", [dbName]);
  if (!exists.rowCount) await admin.query(`create database ${ident(dbName)}`);
  await admin.end();

  const u = new URL(superUrl);
  u.pathname = "/" + dbName;
  const c = new pg.Client({ connectionString: u.toString() });
  await c.connect();
  const lit = (s: string) => c.escapeLiteral(s);

  for (const [role, pw] of [["app_owner", need("APP_OWNER_PASSWORD")], ["app_user", need("APP_USER_PASSWORD")]] as const) {
    const r = await c.query("select 1 from pg_roles where rolname = $1", [role]);
    if (r.rowCount) await c.query(`alter role ${role} login nosuperuser nobypassrls password ${lit(pw)}`);
    else await c.query(`create role ${role} login nosuperuser nobypassrls password ${lit(pw)}`);
  }
  await c.query(`alter database ${ident(dbName)} owner to app_owner`);
  await c.query(`revoke all on database ${ident(dbName)} from public`);
  await c.query(`grant connect on database ${ident(dbName)} to app_user`);
  await c.query("alter schema public owner to app_owner");
  await c.query("revoke all on schema public from public");
  await c.query("grant usage on schema public to app_user");
  await c.query("create extension if not exists btree_gist");
  await c.query("create extension if not exists pg_trgm");
  await c.query("create extension if not exists pgcrypto");
  await c.query("alter default privileges for role app_owner in schema public grant select, insert, update, delete on tables to app_user");
  await c.query("alter default privileges for role app_owner in schema public grant usage, select on sequences to app_user");
  await c.end();
  console.log(`Bootstrap complete for database "${dbName}".`);
}
main().catch((e) => { console.error(e); process.exit(1); });
