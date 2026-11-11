// RLS / authorisation test suite. Run: npm run db:test   (needs the dev database running and seeded)
// Fixtures are created as app_owner; every assertion runs as app_user through withUser(), exactly like the app.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import pg from "pg";
import { loadEnv, need } from "../env";

loadEnv();
const { withUser } = await import("../../src/lib/db");
const { pool } = await import("../../src/lib/pool");

const owner = new pg.Client({ connectionString: need("DATABASE_OWNER_URL") });
const tag = randomUUID().slice(0, 8);
const ids = { east: "", west: "", mgrEast: randomUUID(), mgrWest: randomUUID(), admin: randomUUID(), adminHelper: "" };
let eastRegion = "", westRegion = "";

async function makeUser(id: string, roleKey: string, regionCode: string | null) {
  await owner.query(`insert into "user" (id, name, email, "emailVerified") values ($1,$2,$3,true)`, [id, `Test ${roleKey}`, `${id}@test.local`]);
  await owner.query(`insert into profiles (user_id, full_name) values ($1,$2)`, [id, `Test ${roleKey} ${tag}`]);
  await owner.query(
    `insert into user_roles (user_id, role_id, region_id)
     select $1, r.id, (select id from regions where code = $3) from roles r where r.key = $2`,
    [id, roleKey, regionCode],
  );
}

const asUser = <T>(uid: string | null, sql: string, params: unknown[] = []) =>
  withUser(uid, (tx) => tx.rows<T & pg.QueryResultRow>(sql, params));

async function rejects(p: Promise<unknown>, pattern: RegExp) {
  await assert.rejects(p, (e: Error) => pattern.test(e.message), `expected rejection matching ${pattern}`);
}

before(async () => {
  await owner.connect();
  eastRegion = (await owner.query(`select id from regions where code = 'REG-001'`)).rows[0].id;
  westRegion = (await owner.query(`select id from regions where code = 'REG-002'`)).rows[0].id;
  await makeUser(ids.mgrEast, "branch_manager", "REG-001");
  await makeUser(ids.mgrWest, "branch_manager", "REG-002");
  await makeUser(ids.admin, "super_admin", null);
});

after(async () => {
  try {
    await owner.query(`delete from "user" where id = any($1)`, [[ids.mgrEast, ids.mgrWest, ids.admin]]);
  } finally {
    await owner.end();
    await pool.end();
  }
});

describe("role hygiene", () => {
  it("runtime role is not superuser, not BYPASSRLS and owns nothing", async () => {
    const [r] = await asUser<{ rolsuper: boolean; rolbypassrls: boolean }>(
      ids.admin, `select rolsuper, rolbypassrls from pg_roles where rolname = current_user`);
    assert.equal(r.rolsuper, false);
    assert.equal(r.rolbypassrls, false);
    const owned = await asUser(ids.admin,
      `select 1 from pg_tables where schemaname = 'public' and tableowner = current_user`);
    assert.equal(owned.length, 0);
  });

  it("every public table has RLS enabled (except Better Auth infrastructure)", async () => {
    const allow = ["user", "session", "account", "verification", "twoFactor", "schema_migrations"];
    const rows = await owner.query(
      `select tablename from pg_tables t join pg_class c on c.relname = t.tablename and c.relnamespace = 'public'::regnamespace
       where t.schemaname = 'public' and not c.relrowsecurity and t.tablename <> all($1)`, [allow]);
    assert.deepEqual(rows.rows, [], `tables without RLS: ${rows.rows.map((r) => r.tablename).join(", ")}`);
  });
});

describe("region isolation", () => {
  it("a regional manager sees only their own region", async () => {
    const east = await asUser<{ code: string }>(ids.mgrEast, `select code from regions order by code`);
    const west = await asUser<{ code: string }>(ids.mgrWest, `select code from regions order by code`);
    assert.deepEqual(east.map((r) => r.code), ["REG-001"]);
    assert.deepEqual(west.map((r) => r.code), ["REG-002"]);
  });

  it("branches follow the same rule, plus the shared Head Office branch", async () => {
    const b = await asUser<{ name: string; region_id: string | null }>(ids.mgrEast, `select name, region_id from branches`);
    assert.ok(b.every((x) => x.region_id === eastRegion || x.region_id === null));
    assert.ok(b.some((x) => x.name === "Dammam"));
    assert.ok(!b.some((x) => x.name === "Jeddah"));
  });

  it("Super Admin sees all five regions", async () => {
    const all = await asUser(ids.admin, `select 1 from regions`);
    assert.equal(all.length, 5);
  });

  it("an anonymous context sees nothing", async () => {
    assert.equal((await asUser(null, `select 1 from regions`)).length, 0);
    assert.equal((await asUser(null, `select 1 from branches`)).length, 0);
    assert.equal((await asUser(null, `select 1 from settings`)).length, 0);
  });

  it("a manager cannot create or edit regions", async () => {
    await rejects(asUser(ids.mgrEast, `insert into regions (code, short_code, name) values ('REG-099','R99','Nope')`), /row-level security/);
    const upd = await withUser(ids.mgrEast, (tx) => tx.client.query(`update regions set name = 'Hacked' where id = $1`, [eastRegion]));
    assert.equal(upd.rowCount, 0);
  });
});

describe("permissions", () => {
  it("has_perm is region-scoped for regional roles and global for Super Admin", async () => {
    const q = (uid: string, region: string) =>
      withUser(uid, (tx) => tx.one<{ ok: boolean }>(`select app.has_perm('crew.manage', $1) as ok`, [region]));
    assert.equal((await q(ids.mgrEast, eastRegion))!.ok, true);
    assert.equal((await q(ids.mgrEast, westRegion))!.ok, false);
    assert.equal((await q(ids.admin, westRegion))!.ok, true);
  });

  it("a manager cannot grant themselves roles", async () => {
    await rejects(
      asUser(ids.mgrEast, `insert into user_roles (user_id, role_id, region_id)
        select $1, id, $2 from roles where key = 'branch_admin'`, [ids.mgrEast, eastRegion]),
      /row-level security/);
    await rejects(
      asUser(ids.mgrEast, `insert into user_roles (user_id, role_id) select $1, id from roles where key = 'super_admin'`, [ids.mgrEast]),
      /row-level security|region_id is required|global/);
  });

  it("users see their own role assignments but not another region's", async () => {
    const mine = await asUser<{ user_id: string }>(ids.mgrEast, `select user_id from user_roles`);
    assert.ok(mine.some((r) => r.user_id === ids.mgrEast));
    assert.ok(!mine.some((r) => r.user_id === ids.mgrWest));
  });

  it("a user cannot deactivate their own account", async () => {
    await rejects(asUser(ids.mgrEast, `update profiles set is_active = false where user_id = $1`, [ids.mgrEast]), /user administrators|row-level/);
  });

  it("a regional role cannot hold a global assignment and vice versa (scope trigger)", async () => {
    await rejects(
      owner.query(`insert into user_roles (user_id, role_id) select $1, id from roles where key = 'branch_manager'`, [ids.mgrEast]),
      /region_id is required/);
    await rejects(
      owner.query(`insert into user_roles (user_id, role_id, region_id) select $1, id, $2 from roles where key = 'super_admin'`, [ids.admin, eastRegion]),
      /must be NULL/);
  });

  it("deactivating an account removes all of its access", async () => {
    await owner.query(`update profiles set is_active = false where user_id = $1`, [ids.mgrWest]);
    try {
      assert.equal((await asUser(ids.mgrWest, `select 1 from regions`)).length, 0);
    } finally {
      await owner.query(`update profiles set is_active = true where user_id = $1`, [ids.mgrWest]);
    }
    assert.equal((await asUser(ids.mgrWest, `select 1 from regions`)).length, 1);
  });
});

describe("audit log", () => {
  it("is readable only with audit.read; managers get nothing", async () => {
    assert.equal((await asUser(ids.mgrEast, `select 1 from audit_logs`)).length, 0);
    assert.ok((await asUser(ids.admin, `select 1 from audit_logs limit 1`)).length > 0);
  });

  it("is append-only for everyone, including the owner", async () => {
    await rejects(asUser(ids.admin, `insert into audit_logs (action) values ('forged')`), /permission denied/);
    await rejects(asUser(ids.admin, `update audit_logs set action = 'x'`), /permission denied/);
    await rejects(asUser(ids.admin, `delete from audit_logs`), /permission denied/);
    await rejects(owner.query(`delete from audit_logs where id = (select min(id) from audit_logs)`), /append-only/);
    await rejects(owner.query(`truncate audit_logs`), /append-only/);
  });

  it("records row changes with the acting user", async () => {
    await withUser(ids.admin, (tx) => tx.client.query(
      `update settings set value = value where key = 'finance.currency' and region_id is null`));
    await withUser(ids.admin, (tx) => tx.client.query(
      `update settings set value = '"SAR"'::jsonb where key = 'finance.currency' and region_id is null`));
    const rows = await asUser<{ actor_user_id: string; action: string }>(ids.admin,
      `select actor_user_id, action from audit_logs where table_name = 'settings' order by id desc limit 1`);
    assert.equal(rows[0].actor_user_id, ids.admin);
    assert.equal(rows[0].action, "UPDATE");
  });
});

describe("document counters", () => {
  it("cannot be touched directly, only through app.next_counter()", async () => {
    await rejects(asUser(ids.admin, `select * from document_counters`), /permission denied/);
    const scope = `test-${tag}`;
    const a = await withUser(ids.admin, (tx) => tx.one<{ n: string }>(`select app.next_counter($1) as n`, [scope]));
    const b = await withUser(ids.admin, (tx) => tx.one<{ n: string }>(`select app.next_counter($1) as n`, [scope]));
    assert.equal(a!.n, "1");
    assert.equal(b!.n, "2");
    await owner.query(`delete from document_counters where scope = $1`, [scope]);
  });
});
