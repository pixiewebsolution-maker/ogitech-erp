// Equipment: region registers, certificate-driven due dates, maintenance, allocation rules, transfers.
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
const u = { admin: randomUUID(), adminE: randomUUID(), adminW: randomUUID(), mgrE: randomUUID(), mgrW: randomUUID(), helperE: randomUUID() };
let east = "", west = "", eastBranch = "", westBranch = "", westBranch2 = "", utType = "", gaugeType = "", empEast = "", empWest = "", client = "", project = "", projectWest = "";
const ids: Record<string, string> = {};
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const as = <T>(uid: string | null, sql: string, params: unknown[] = []) => withUser(uid, (tx) => tx.rows<T & pg.QueryResultRow>(sql, params));
async function rejects(p: Promise<unknown>, re: RegExp) { await assert.rejects(p, (e: Error) => re.test(e.message), `expected rejection matching ${re}`); }
async function makeUser(id: string, role: string, regionId: string | null) {
  await owner.query(`insert into "user" (id, name, email, "emailVerified") values ($1,$2,$3,true)`, [id, `T ${role}`, `${id}@test.local`]);
  await owner.query(`insert into profiles (user_id, full_name) values ($1,$2)`, [id, `T ${role} ${tag}`]);
  await owner.query(`insert into user_roles (user_id, role_id, region_id) select $1, id, $3 from roles where key = $2`, [id, role, regionId]);
}
const newAsset = (uid: string, typeId: string, name: string, serial: string | null, extra: Record<string, unknown> = {}) =>
  withUser(uid, (tx) => tx.one<{ id: string; asset_tag: string; qr_token: string }>(
    `insert into assets (type_id, region_id, branch_id, name, serial_no, custodian_employee_id) values ($1,$2,$3,$4,$5,$6) returning id, asset_tag, qr_token`,
    [typeId, extra.region ?? east, extra.branch ?? eastBranch, name, serial, extra.custodian ?? null]));

before(async () => {
  await owner.connect();
  east = (await owner.query(`select id from regions where code='REG-001'`)).rows[0].id;
  west = (await owner.query(`select id from regions where code='REG-002'`)).rows[0].id;
  eastBranch = (await owner.query(`select id from branches where region_id=$1 order by name limit 1`, [east])).rows[0].id;
  const wb = (await owner.query(`select id from branches where region_id=$1 order by name limit 2`, [west])).rows;
  westBranch = wb[0].id; westBranch2 = wb[1].id;
  utType = (await owner.query(`select id from equipment_types where name='Ultrasonic Flaw Detector'`)).rows[0].id;
  gaugeType = (await owner.query(`select id from equipment_types where name='Hand Tools'`)).rows[0].id;
  empEast = (await owner.query(`select id from employees where region_id=$1 and is_sample limit 1`, [east])).rows[0].id;
  empWest = (await owner.query(`select id from employees where region_id=$1 and is_sample limit 1`, [west])).rows[0].id;
  await makeUser(u.admin, "super_admin", null);
  await makeUser(u.adminE, "branch_admin", east);
  await makeUser(u.adminW, "branch_admin", west);
  await makeUser(u.mgrE, "branch_manager", east);
  await makeUser(u.mgrW, "branch_manager", west);
  await makeUser(u.helperE, "field_helper", east);
  client = (await owner.query(`insert into clients (name, is_sample, region_id) values ($1, true, $2) returning id`, [`Eq client ${tag}`, east])).rows[0].id;
  const mk = async (region: string) => (await owner.query(
    `insert into projects (project_code, client_id, region_id, title, primary_service_code, status, is_sample) values ($1,$2,$3,$4,'NDT-002','planning',true) returning id`,
    [`NDT-002-TEST-${tag}-${region === east ? "E" : "W"}`, client, region, `Eq project ${tag}`])).rows[0].id as string;
  project = await mk(east); projectWest = await mk(west);
});

after(async () => {
  try {
    await owner.query(`delete from asset_reservations where project_id = any($1)`, [[project, projectWest]]);
    await owner.query(`delete from assets where name like $1`, [`T-${tag}%`]);
    await owner.query(`delete from projects where id = any($1)`, [[project, projectWest]]);
    await owner.query(`delete from clients where id = $1`, [client]);
    await owner.query(`delete from "user" where id = any($1)`, [Object.values(u)]);
  } finally { await owner.end(); await pool.end(); }
});

describe("regional registers", () => {
  it("each region registers its own equipment, with a generated tag and QR token", async () => {
    const a = (await newAsset(u.adminE, utType, `T-${tag} UT detector`, `SN-${tag}-1`, { custodian: empEast }))!;
    ids.ut = a.id;
    assert.match(a.asset_tag, /^EQ01-R1-\d{6}$/);
    assert.match(a.qr_token, /^[0-9a-f]{24}$/);
    await rejects(newAsset(u.adminW, utType, `T-${tag} sneaky`, null), /row-level security/);           // west admin cannot register into east
    await rejects(newAsset(u.mgrE, utType, `T-${tag} manager`, null), /row-level security/);            // managers read, they do not register
  });

  it("is isolated: other regions see nothing, field staff read but cannot edit", async () => {
    assert.equal((await as(u.adminW, `select 1 from assets where id = $1`, [ids.ut])).length, 0);
    assert.equal((await as(u.mgrW, `select 1 from assets where id = $1`, [ids.ut])).length, 0);
    assert.equal((await as(u.helperE, `select 1 from assets where id = $1`, [ids.ut])).length, 1);
    assert.equal((await as(u.admin, `select 1 from assets where id = $1`, [ids.ut])).length, 1);
    const r = await withUser(u.helperE, (tx) => tx.client.query(`update assets set notes = 'x' where id = $1`, [ids.ut]));
    assert.equal(r.rowCount, 0);
  });

  it("enforces data rules", async () => {
    await rejects(newAsset(u.adminE, utType, `T-${tag} dup`, `sn-${tag}-1`), /duplicate key|already exists/);                       // same serial, same region (case-insensitive)
    await rejects(newAsset(u.adminE, utType, `T-${tag} custodian`, `SN-${tag}-2`, { custodian: empWest }), /custodian must be/);
    await rejects(newAsset(u.adminE, utType, `T-${tag} branch`, `SN-${tag}-3`, { branch: westBranch }), /branch does not belong/);
    await rejects(as(u.adminE, `insert into assets (type_id, region_id, branch_id, name, quantity) values ($1,$2,$3,$4,5)`, [utType, east, eastBranch, `T-${tag} qty`]), /serialised item/);
    const bulk = await as<{ quantity: number }>(u.adminE, `insert into assets (type_id, region_id, branch_id, name, quantity) values ($1,$2,$3,$4,12) returning quantity`, [gaugeType, east, eastBranch, `T-${tag} hand tools`]);
    assert.equal(bulk[0].quantity, 12);
    await rejects(as(u.adminE, `update assets set asset_tag = 'X' where id = $1`, [ids.ut]), /immutable/);
    await rejects(as(u.admin, `update assets set region_id = $2, branch_id = $3 where id = $1`, [ids.ut, west, westBranch]), /only through an approved transfer/);
  });
});

describe("certificates and maintenance", () => {
  it("the latest certificate drives the due dates", async () => {
    await as(u.adminE, `insert into asset_certificates (asset_id, kind, cert_number, issued_on, expires_on) values ($1,'calibration','C-1',$2,$3)`, [ids.ut, day(-300), day(65)]);
    let a = (await as<{ calibration_due: string; last_calibration_on: string }>(u.adminE, `select calibration_due::text, last_calibration_on::text from assets where id = $1`, [ids.ut]))[0];
    assert.equal(a.calibration_due, day(65));
    await as(u.adminE, `insert into asset_certificates (asset_id, kind, cert_number, issued_on, expires_on) values ($1,'calibration','C-2',$2,$3)`, [ids.ut, day(-1), day(364)]);
    a = (await as<{ calibration_due: string; last_calibration_on: string }>(u.adminE, `select calibration_due::text, last_calibration_on::text from assets where id = $1`, [ids.ut]))[0];
    assert.equal(a.calibration_due, day(364));
    await rejects(as(u.mgrE, `insert into asset_certificates (asset_id, kind, issued_on, expires_on) values ($1,'inspection',$2,$3)`, [ids.ut, day(-1), day(10)]), /row-level security/);
    await rejects(as(u.adminE, `insert into asset_certificates (asset_id, kind, issued_on, expires_on) values ($1,'inspection',$2,$3)`, [ids.ut, day(10), day(1)]), /check constraint|expires_on >= issued_on/);
  });

  it("maintenance takes the asset out of service and returns it when closed", async () => {
    const m = (await as<{ id: string }>(u.adminE, `insert into asset_maintenance (asset_id, kind, description) values ($1,'repair','Probe cable replaced') returning id`, [ids.ut]))[0].id;
    assert.equal((await as<{ status: string }>(u.adminE, `select status from assets where id = $1`, [ids.ut]))[0].status, "under_maintenance");
    await rejects(as(u.adminE, `insert into asset_reservations (asset_id, project_id, period) values ($1,$2,daterange($3::date,$4::date,'[]'))`, [ids.ut, project, day(1), day(3)]), /not available/);
    await as(u.adminE, `update asset_maintenance set status = 'done', cost = 120 where id = $1`, [m]);
    assert.equal((await as<{ status: string }>(u.adminE, `select status from assets where id = $1`, [ids.ut]))[0].status, "available");
    await rejects(as(u.adminE, `update asset_maintenance set status = 'open' where id = $1`, [m]), /cannot be reopened/);
    const h = await as<{ to_status: string }>(u.adminE, `select to_status from asset_status_history where asset_id = $1 order by id`, [ids.ut]);
    assert.deepEqual(h.map((x) => x.to_status), ["available", "under_maintenance", "available"]);
  });
});

describe("allocation to projects", () => {
  it("needs calibration that covers the whole period, and never double-books", async () => {
    // a second detector with no calibration at all
    const bare = (await newAsset(u.adminE, utType, `T-${tag} bare`, `SN-${tag}-B`))!;
    await rejects(as(u.mgrE, `insert into asset_reservations (asset_id, project_id, period) values ($1,$2,daterange($3::date,$4::date,'[]'))`, [bare.id, project, day(1), day(3)]), /calibration is missing/);
    await rejects(as(u.mgrE, `insert into asset_reservations (asset_id, project_id, period) values ($1,$2,daterange($3::date,$4::date,'[]'))`, [ids.ut, project, day(300), day(400)]), /expires before the end/);
    ids.res = (await as<{ id: string }>(u.mgrE, `insert into asset_reservations (asset_id, project_id, period) values ($1,$2,daterange($3::date,$4::date,'[]')) returning id`, [ids.ut, project, day(1), day(5)]))[0].id;
    await rejects(as(u.mgrE, `insert into asset_reservations (asset_id, project_id, period) values ($1,$2,daterange($3::date,$4::date,'[]'))`, [ids.ut, project, day(4), day(8)]), /no_overlap|conflicting key|overlap/);
    await as(u.mgrE, `insert into asset_reservations (asset_id, project_id, period) values ($1,$2,daterange($3::date,$4::date,'[]'))`, [ids.ut, project, day(6), day(9)]);   // adjacent dates are fine
    await rejects(as(u.mgrW, `insert into asset_reservations (asset_id, project_id, period) values ($1,$2,daterange($3::date,$4::date,'[]'))`, [ids.ut, projectWest, day(20), day(22)]), /row-level security|belongs to another region|unknown asset/);
    await rejects(as(u.admin, `insert into asset_reservations (asset_id, project_id, period) values ($1,$2,daterange($3::date,$4::date,'[]'))`, [ids.ut, projectWest, day(20), day(22)]), /belongs to another region/);
  });

  it("releasing frees the dates; a released allocation cannot be edited", async () => {
    await rejects(as(u.mgrE, `update asset_reservations set period = daterange($2::date,$3::date,'[]') where id = $1`, [ids.res, day(2), day(3)]), /cannot be changed/);
    await as(u.mgrE, `update asset_reservations set released_at = now() where id = $1`, [ids.res]);
    await as(u.mgrE, `insert into asset_reservations (asset_id, project_id, period) values ($1,$2,daterange($3::date,$4::date,'[]'))`, [ids.ut, project, day(2), day(4)]);
  });
});

describe("transfers between regions", () => {
  it("cannot start while the item is allocated; the region owns it until receipt", async () => {
    await rejects(as(u.mgrE, `insert into asset_transfers (asset_id, to_region_id, reason) values ($1,$2,'Needed in the west')`, [ids.ut, west]), /release the equipment/);
    await as(u.mgrE, `update asset_reservations set released_at = now() where asset_id = $1`, [ids.ut]);
    await rejects(as(u.mgrW, `insert into asset_transfers (asset_id, to_region_id) values ($1,$2)`, [ids.ut, west]), /row-level security|unknown asset/);
    ids.tr = (await as<{ id: string }>(u.mgrE, `insert into asset_transfers (asset_id, to_region_id, reason) values ($1,$2,'Needed in the west') returning id`, [ids.ut, west]))[0].id;
    await rejects(as(u.mgrE, `insert into asset_transfers (asset_id, to_region_id) values ($1,$2)`, [ids.ut, west]), /duplicate key|one_open/);
    assert.equal((await as(u.adminW, `select 1 from asset_transfers where id = $1`, [ids.tr])).length, 1);      // destination sees it coming
    // ...including what is coming, although it cannot read the asset itself until receipt
    assert.equal((await as(u.adminW, `select 1 from assets where id = $1`, [ids.ut])).length, 0);
    const snap = (await as<{ asset_tag: string; asset_name: string }>(u.adminW, `select asset_tag, asset_name from asset_transfers where id = $1`, [ids.tr]))[0];
    assert.match(snap.asset_tag, /^EQ\d{2}-R\d-\d{6}$/);
    assert.ok(snap.asset_name.length > 1);
    // a region cannot read other regions' rows, so the transfer carries both region names, and a directory lists the targets
    const names = (await as<{ from_region_code: string; to_region_code: string }>(u.adminW, `select from_region_code, to_region_code from asset_transfers where id = $1`, [ids.tr]))[0];
    assert.deepEqual([names.from_region_code, names.to_region_code], ["REG-001", "REG-002"]);
    assert.equal((await as(u.adminW, `select code from regions`)).length, 1);
    assert.equal((await as(u.adminW, `select code from app.region_directory()`)).length, 5);
    await rejects(as(u.mgrE, `update asset_transfers set status = 'approved' where id = $1`, [ids.tr]), /only Head Office/);
    await rejects(as(u.adminW, `update asset_transfers set status = 'received', received_branch_id = $2 where id = $1`, [ids.tr, westBranch]), /cannot move from requested to received/);
  });

  it("Head Office approves, the receiving region confirms, and only then does the asset change region", async () => {
    await as(u.admin, `update asset_transfers set status = 'approved' where id = $1`, [ids.tr]);
    const wrongRegion = await withUser(u.adminE, (tx) => tx.client.query(`update asset_transfers set status = 'received', received_branch_id = $2 where id = $1`, [ids.tr, westBranch]));
    assert.equal(wrongRegion.rowCount, 0);          // the sending region cannot confirm receipt
    await rejects(as(u.adminW, `update asset_transfers set status = 'received' where id = $1`, [ids.tr]), /choose the receiving city/);
    await rejects(as(u.adminW, `update asset_transfers set status = 'received', received_branch_id = $2 where id = $1`, [ids.tr, eastBranch]), /choose the receiving city/);
    assert.equal((await as<{ region_id: string }>(u.adminE, `select region_id from assets where id = $1`, [ids.ut]))[0].region_id, east);
    await as(u.adminW, `update asset_transfers set status = 'received', received_branch_id = $2 where id = $1`, [ids.tr, westBranch2]);
    assert.equal((await as(u.adminE, `select 1 from assets where id = $1`, [ids.ut])).length, 0);
    const now = (await as<{ region_id: string; branch_id: string; custodian_employee_id: string | null }>(u.adminW, `select region_id, branch_id, custodian_employee_id from assets where id = $1`, [ids.ut]))[0];
    assert.deepEqual([now.region_id, now.branch_id, now.custodian_employee_id], [west, westBranch2, null]);
    // history stays readable to both ends
    assert.equal((await as(u.adminE, `select 1 from asset_transfers where id = $1`, [ids.tr])).length, 1);
  });

  it("a rejected request needs a reason and leaves the asset where it is", async () => {
    const a = (await newAsset(u.adminW, utType, `T-${tag} west unit`, `SN-${tag}-W`, { region: west, branch: westBranch }))!;
    const t = (await as<{ id: string }>(u.mgrW, `insert into asset_transfers (asset_id, to_region_id) values ($1,$2) returning id`, [a.id, east]))[0].id;
    await rejects(as(u.admin, `update asset_transfers set status = 'rejected' where id = $1`, [t]), /reason is required/);
    await as(u.admin, `update asset_transfers set status = 'rejected', decision_note = 'Needed locally' where id = $1`, [t]);
    assert.equal((await as<{ region_id: string }>(u.adminW, `select region_id from assets where id = $1`, [a.id]))[0].region_id, west);
  });
});

describe("catalogue", () => {
  it("is readable by everyone signed in and editable only by Super Admin", async () => {
    assert.equal((await as<{ n: string }>(u.helperE, `select count(*)::text as n from equipment_types`))[0].n, "87");
    const r = await withUser(u.adminE, (tx) => tx.client.query(`update equipment_types set interval_days = 1 where name = 'Thickness Gauge'`));
    assert.equal(r.rowCount, 0);
  });
});
