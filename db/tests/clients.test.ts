// Client portal / RFQ authorisation tests (Phase 3a).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import pg from "pg";
import { loadEnv, need } from "../env";

loadEnv();
const { withUser } = await import("../../src/lib/db");
const { pool } = await import("../../src/lib/pool");

const owner = new pg.Client({ connectionString: need("DATABASE_OWNER_URL") });
const tag = randomUUID().slice(0, 6);
const u = { admin: randomUUID(), ca: randomUUID(), cb: randomUUID(), mgrEast: randomUUID(), mgrWest: randomUUID() };
let east = "", west = "", clientA = "", clientB = "", managerEmp = "", rfqA = "", rfqB = "";

const as = <T>(uid: string | null, sql: string, params: unknown[] = []) => withUser(uid, (tx) => tx.rows<T & pg.QueryResultRow>(sql, params));
async function rejects(p: Promise<unknown>, re: RegExp) {
  await assert.rejects(p, (e: Error) => re.test(e.message), `expected rejection matching ${re}`);
}
async function makeUser(id: string, role: string | null, regionId: string | null) {
  await owner.query(`insert into "user" (id, name, email, "emailVerified") values ($1,$2,$3,true)`, [id, `T ${role ?? "client"}`, `${id}@test.local`]);
  await owner.query(`insert into profiles (user_id, full_name) values ($1,$2)`, [id, `T ${role ?? "client"} ${tag}`]);
  if (role) await owner.query(`insert into user_roles (user_id, role_id, region_id) select $1, id, $3 from roles where key = $2`, [id, role, regionId]);
}
async function makeClient(name: string, contact: string) {
  const c = await owner.query(`insert into clients (name, is_sample) values ($1, true) returning id`, [name]);
  await owner.query(`insert into client_contacts (client_id, user_id, full_name, email, is_primary) values ($1,$2,'Contact',$3,true)`, [c.rows[0].id, contact, `${contact}@test.local`]);
  return c.rows[0].id as string;
}
const newRfq = (uid: string, clientId: string, title: string) =>
  withUser(uid, (tx) => tx.one<{ id: string; rfq_no: string }>(
    `insert into rfqs (client_id, submitted_by, title) values ($1,$2,$3) returning id, rfq_no`, [clientId, uid, title]));

before(async () => {
  await owner.connect();
  east = (await owner.query(`select id from regions where code='REG-001'`)).rows[0].id;
  west = (await owner.query(`select id from regions where code='REG-002'`)).rows[0].id;
  managerEmp = (await owner.query(`select e.id from employees e join designations d on d.id = e.designation_id where e.region_id = $1 and d.name = 'Branch Manager' and e.status = 'active' order by e.employee_no limit 1`, [east])).rows[0].id;
  await makeUser(u.admin, "super_admin", null);
  await makeUser(u.mgrEast, "branch_manager", east);
  await makeUser(u.mgrWest, "branch_manager", west);
  await makeUser(u.ca, null, null);
  await makeUser(u.cb, null, null);
  clientA = await makeClient(`Client A ${tag}`, u.ca);
  clientB = await makeClient(`Client B ${tag}`, u.cb);
});

after(async () => {
  try {
    await owner.query(`delete from rfqs where client_id = any($1)`, [[clientA, clientB]]);
    await owner.query(`delete from clients where id = any($1)`, [[clientA, clientB]]);
    await owner.query(`delete from "user" where id = any($1)`, [Object.values(u)]);
  } finally {
    await owner.end();
    await pool.end();
  }
});

describe("client isolation", () => {
  it("a client sees only their own company and RFQs", async () => {
    rfqA = (await newRfq(u.ca, clientA, `A one ${tag}`))!.id;
    rfqB = (await newRfq(u.cb, clientB, `B one ${tag}`))!.id;
    assert.deepEqual((await as<{ id: string }>(u.ca, `select id from clients where id = any($1)`, [[clientA, clientB]])).map((r) => r.id), [clientA]);
    assert.deepEqual((await as<{ id: string }>(u.ca, `select id from rfqs where client_id = any($1)`, [[clientA, clientB]])).map((r) => r.id), [rfqA]);
    assert.deepEqual((await as<{ id: string }>(u.cb, `select id from rfqs where client_id = any($1)`, [[clientA, clientB]])).map((r) => r.id), [rfqB]);
  });

  it("a client sees none of the internal data", async () => {
    assert.equal((await as(u.ca, `select 1 from employees`)).length, 0);
    assert.equal((await as(u.ca, `select 1 from regions`)).length, 0);
    assert.equal((await as(u.ca, `select 1 from audit_logs`)).length, 0);
    assert.equal((await as(u.ca, `select 1 from attendance`)).length, 0);
    assert.equal((await as(u.ca, `select 1 from user_roles where user_id <> $1`, [u.ca])).length, 0);
  });

  it("a client can read the service catalogue but not change it", async () => {
    assert.equal((await as<{ n: string }>(u.ca, `select count(*)::text as n from services`))[0].n, "563");
    const r = await withUser(u.ca, (tx) => tx.client.query(`update services set name = 'x' where code = 'NDT-001'`));
    assert.equal(r.rowCount, 0);
  });

  it("a client cannot submit an RFQ for another company or pre-set its status", async () => {
    await rejects(newRfq(u.ca, clientB, "Sneaky"), /row-level security/);
    await rejects(as(u.ca, `insert into rfqs (client_id, submitted_by, title, status) values ($1,$2,'Pre-approved','assigned')`, [clientA, u.ca]), /row-level security/);
  });

  it("staff outside Head Office cannot see unassigned RFQs", async () => {
    assert.equal((await as(u.mgrEast, `select 1 from rfqs where id = $1`, [rfqA])).length, 0);
    assert.equal((await as(u.admin, `select 1 from rfqs where id = $1`, [rfqA])).length, 1);
  });
});

describe("RFQ rules", () => {
  it("numbers RFQs and records the submission in the timeline", async () => {
    const r = await owner.query(`select rfq_no from rfqs where id = $1`, [rfqA]);
    assert.match(r.rows[0].rfq_no, /^RFQ-\d{2}-\d{4}$/);
    const ev = await as<{ to_status: string }>(u.ca, `select to_status from rfq_events where rfq_id = $1 order by id`, [rfqA]);
    assert.deepEqual(ev.map((e) => e.to_status), ["submitted"]);
  });

  it("clients may only cancel; they cannot edit or advance their RFQ", async () => {
    const edit = await withUser(u.ca, (tx) => tx.client.query(`update rfqs set title = 'Changed' where id = $1`, [rfqA]).catch((e: Error) => e));
    assert.ok(edit instanceof Error && /may only cancel/.test(edit.message));
    await rejects(as(u.ca, `update rfqs set status = 'under_review' where id = $1`, [rfqA]), /may only cancel/);
    const other = await withUser(u.cb, (tx) => tx.client.query(`update rfqs set status = 'cancelled' where id = $1`, [rfqA]));
    assert.equal(other.rowCount, 0);
  });

  it("only valid status moves are possible, and each move is logged", async () => {
    await rejects(as(u.admin, `update rfqs set status = 'quoted' where id = $1`, [rfqA]), /cannot move from submitted to quoted/);
    await as(u.admin, `update rfqs set status = 'under_review' where id = $1`, [rfqA]);
    await rejects(as(u.admin, `update rfqs set status = 'assigned' where id = $1`, [rfqA]), /assign a region and a manager/);
    await rejects(as(u.admin, `update rfqs set status = 'declined' where id = $1`, [rfqA]), /reason is required/);
    const ev = await as<{ to_status: string }>(u.admin, `select to_status from rfq_events where rfq_id = $1 order by id`, [rfqA]);
    assert.deepEqual(ev.map((e) => e.to_status), ["submitted", "under_review"]);
  });

  it("a client cannot cancel once the RFQ has been assigned", async () => {
    await as(u.admin, `update rfqs set status = 'assigned', assigned_region_id = $2, assigned_manager_id = $3 where id = $1`, [rfqA, east, managerEmp]);
    const r = await withUser(u.ca, (tx) => tx.client.query(`update rfqs set status = 'cancelled' where id = $1`, [rfqA]));
    assert.equal(r.rowCount, 0);
  });

  it("an assigned RFQ becomes visible to its region only", async () => {
    assert.equal((await as(u.mgrEast, `select 1 from rfqs where id = $1`, [rfqA])).length, 1);
    assert.equal((await as(u.mgrWest, `select 1 from rfqs where id = $1`, [rfqA])).length, 0);
    assert.equal((await as(u.mgrEast, `select 1 from rfqs where id = $1`, [rfqB])).length, 0);
  });

  it("a client can cancel their own RFQ while it is unassigned", async () => {
    await as(u.cb, `update rfqs set status = 'cancelled', status_note = 'No longer needed' where id = $1`, [rfqB]);
    const r = await as<{ status: string }>(u.cb, `select status from rfqs where id = $1`, [rfqB]);
    assert.equal(r[0].status, "cancelled");
  });
});

describe("RFQ attachments", () => {
  it("files follow the RFQ: owner and Head Office can read, another client cannot", async () => {
    const f = await owner.query(
      `insert into files (client_id, kind, storage_path, original_name, mime, size_bytes, sha256, read_perm, uploaded_by)
       values ($1,'rfq_attachment',$2,$3,'application/pdf',1,'x','rfq.read',$4) returning id`, [clientA, `t/${tag}/f`, `t-${tag}.pdf`, u.ca]);
    await owner.query(`insert into rfq_attachments (rfq_id, file_id) values ($1,$2)`, [rfqA, f.rows[0].id]);
    const id = f.rows[0].id;
    assert.equal((await as(u.ca, `select 1 from files where id = $1`, [id])).length, 1);
    assert.equal((await as(u.admin, `select 1 from files where id = $1`, [id])).length, 1);
    assert.equal((await as(u.mgrEast, `select 1 from files where id = $1`, [id])).length, 1);   // assigned to REG-001
    assert.equal((await as(u.mgrWest, `select 1 from files where id = $1`, [id])).length, 0);
    assert.equal((await as(u.cb, `select 1 from files where id = $1`, [id])).length, 0);
    await owner.query(`delete from rfq_attachments where file_id = $1`, [id]);
    await owner.query(`delete from files where id = $1`, [id]);
  });
});

describe("notification helpers", () => {
  it("fan out to a role and to a client's contacts", async () => {
    const roleCount = await withUser(u.ca, (tx) => tx.one<{ n: number }>(`select app.notify_role('qaqc_engineer', 'test.ping', 'Test ping', null, 'rfq', $1) as n`, [rfqA]));
    assert.ok(roleCount!.n >= 1);
    const clientCount = await withUser(u.admin, (tx) => tx.one<{ n: number }>(`select app.notify_client($1, 'test.ping', 'Test ping', null, 'rfq', $2) as n`, [clientA, rfqA]));
    assert.equal(clientCount!.n, 1);
    const mine = await as<{ title: string }>(u.ca, `select title from notifications where type = 'test.ping'`);
    assert.equal(mine.length, 1);
    await owner.query(`delete from notifications where type = 'test.ping'`);
  });
});
