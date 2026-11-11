// People-module authorisation tests (Phase 1). Fixtures use a temporary designation so they never disturb real/demo headcount.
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
const u = { admin: randomUUID(), hrEast: randomUUID(), helperEast: randomUUID(), hrWest: randomUUID() };
let east = "", west = "", eastBranch = "", westBranch = "", desig = "", dept = "";
const emp: Record<string, string> = {};

const as = <T>(uid: string | null, sql: string, params: unknown[] = []) =>
  withUser(uid, (tx) => tx.rows<T & pg.QueryResultRow>(sql, params));
async function rejects(p: Promise<unknown>, re: RegExp) {
  await assert.rejects(p, (e: Error) => re.test(e.message), `expected rejection matching ${re}`);
}
async function makeUser(id: string, role: string, regionId: string | null) {
  await owner.query(`insert into "user" (id, name, email, "emailVerified") values ($1,$2,$3,true)`, [id, `T ${role}`, `${id}@test.local`]);
  await owner.query(`insert into profiles (user_id, full_name) values ($1,$2)`, [id, `T ${role} ${tag}`]);
  await owner.query(`insert into user_roles (user_id, role_id, region_id) select $1, id, $3 from roles where key = $2`, [id, role, regionId]);
}
async function addEmployee(name: string, regionId: string, branchId: string, userId: string | null = null) {
  const r = await owner.query(
    `insert into employees (full_name, designation_id, department_id, region_id, branch_id, user_id, is_sample)
     values ($1,$2,$3,$4,$5,$6,true) returning id, employee_no`, [name, desig, dept, regionId, branchId, userId]);
  return r.rows[0] as { id: string; employee_no: string };
}

before(async () => {
  await owner.connect();
  east = (await owner.query(`select id from regions where code='REG-001'`)).rows[0].id;
  west = (await owner.query(`select id from regions where code='REG-002'`)).rows[0].id;
  eastBranch = (await owner.query(`select id from branches where region_id=$1 limit 1`, [east])).rows[0].id;
  westBranch = (await owner.query(`select id from branches where region_id=$1 limit 1`, [west])).rows[0].id;
  dept = (await owner.query(`select id from departments where name='General Tools'`)).rows[0].id;
  const role = (await owner.query(`select id from roles where key='field_helper'`)).rows[0].id;
  desig = (await owner.query(`insert into designations (name, department_id, role_id, sort_order) values ($1,$2,$3,999) returning id`,
    [`Test Designation ${tag}`, dept, role])).rows[0].id;
  await owner.query(`insert into region_positions (region_id, designation_id, authorised_qty) values ($1,$2,1), ($3,$2,1)`, [east, desig, west]);
  await makeUser(u.admin, "super_admin", null);
  await makeUser(u.hrEast, "branch_admin", east);
  await makeUser(u.helperEast, "field_helper", east);
  await makeUser(u.hrWest, "branch_admin", west);
});

after(async () => {
  try {
    await owner.query(`delete from files where original_name like $1`, [`t-${tag}%`]);
    await owner.query(`delete from employees where designation_id = $1`, [desig]);
    await owner.query(`delete from region_positions where designation_id = $1`, [desig]);
    await owner.query(`delete from designations where id = $1`, [desig]);
    await owner.query(`delete from "user" where id = any($1)`, [Object.values(u)]);
  } finally {
    await owner.end();
    await pool.end();
  }
});

describe("headcount and numbering", () => {
  it("generates an immutable employee number from the region", async () => {
    const e = await addEmployee(`Alpha ${tag}`, east, eastBranch, u.helperEast);
    emp.alpha = e.id;
    assert.match(e.employee_no, /^OAG-R1-\d{3}$/);
    await rejects(owner.query(`update employees set employee_no = 'X' where id = $1`, [e.id]), /immutable/);
  });

  it("blocks a second person in a one-seat designation", async () => {
    await rejects(addEmployee(`Beta ${tag}`, east, eastBranch), /authorised headcount reached/);
  });

  it("a departed employee frees the seat; re-activating is blocked while it is taken", async () => {
    await owner.query(`update employees set status = 'resigned' where id = $1`, [emp.alpha]);
    const b = await addEmployee(`Beta ${tag}`, east, eastBranch);
    emp.beta = b.id;
    await rejects(owner.query(`update employees set status = 'active' where id = $1`, [emp.alpha]), /authorised headcount reached/);
    await owner.query(`delete from employees where id = $1`, [emp.beta]);
    await owner.query(`update employees set status = 'active' where id = $1`, [emp.alpha]);
  });

  it("rejects a branch that is not in the employee's region", async () => {
    await rejects(addEmployee(`Gamma ${tag}`, west, eastBranch), /branch does not belong/);
  });
});

describe("employee visibility", () => {
  it("HR staff see their region's employees only; a helper sees only themself", async () => {
    const w = await addEmployee(`Westie ${tag}`, west, westBranch);
    emp.west = w.id;
    const hrEast = await as<{ id: string }>(u.hrEast, `select id from employees where designation_id = $1`, [desig]);
    assert.deepEqual(hrEast.map((r) => r.id), [emp.alpha]);
    const helper = await as<{ id: string }>(u.helperEast, `select id from employees`);
    assert.deepEqual(helper.map((r) => r.id), [emp.alpha]);
    const hrWest = await as<{ id: string }>(u.hrWest, `select id from employees where designation_id = $1`, [desig]);
    assert.deepEqual(hrWest.map((r) => r.id), [emp.west]);
    assert.equal((await as(u.admin, `select 1 from employees where designation_id = $1`, [desig])).length, 2);
  });

  it("HR staff cannot create employees in another region", async () => {
    // give the other region a free seat so the failure can only come from RLS, not from the headcount rule
    await owner.query(`update region_positions set authorised_qty = 3 where region_id = $1 and designation_id = $2`, [west, desig]);
    await rejects(
      as(u.hrEast, `insert into employees (full_name, designation_id, department_id, region_id, branch_id)
                    values ('Intruder', $1, $2, $3, $4)`, [desig, dept, west, westBranch]),
      /row-level security/);
  });

  it("a helper cannot edit employee records, even their own", async () => {
    const r = await withUser(u.helperEast, (tx) => tx.client.query(`update employees set mobile = '000' where id = $1`, [emp.alpha]));
    assert.equal(r.rowCount, 0);
  });
});

describe("transfers", () => {
  it("a Branch Administrator cannot move an employee to another region", async () => {
    await rejects(
      as(u.hrEast, `update employees set region_id = $1, branch_id = $2 where id = $3`, [west, westBranch, emp.alpha]),
      /row-level security|only Super Admin/);
  });

  it("only Super Admin can transfer, and the history row is protected the same way", async () => {
    await rejects(
      as(u.hrEast, `insert into employee_transfers (employee_id, from_region_id, to_region_id, region_id, effective_date)
                    values ($1,$2,$3,$3,current_date)`, [emp.alpha, east, west]),
      /row-level security/);
    await owner.query(`update region_positions set authorised_qty = 2 where region_id = $1 and designation_id = $2`, [west, desig]);
    await withUser(u.admin, async (tx) => {
      await tx.client.query(`update employees set region_id = $1, branch_id = $2 where id = $3`, [west, westBranch, emp.alpha]);
      await tx.client.query(`insert into employee_transfers (employee_id, from_region_id, to_region_id, region_id, effective_date, performed_by)
                             values ($1,$2,$3,$3,current_date,$4)`, [emp.alpha, east, west, u.admin]);
    });
    const now = await as<{ region_id: string }>(u.admin, `select region_id from employees where id = $1`, [emp.alpha]);
    assert.equal(now[0].region_id, west);
    // the old region's HR no longer sees the employee
    assert.equal((await as(u.hrEast, `select 1 from employees where id = $1`, [emp.alpha])).length, 0);
  });
});

describe("attendance and files", () => {
  it("an employee can check in for themself today, but not for others or for another day", async () => {
    const today = (await as<{ d: string }>(u.admin, `select app.today_riyadh()::text as d`))[0].d;
    await as(u.helperEast, `insert into attendance (employee_id, work_date, check_in, source) values ($1,$2::date,now(),'self')`, [emp.alpha, today]);
    await rejects(as(u.helperEast, `insert into attendance (employee_id, work_date, check_in, source)
                                    values ($1,$2::date - 1,now(),'self')`, [emp.alpha, today]), /row-level security/);
    await rejects(as(u.helperEast, `insert into attendance (employee_id, work_date, check_in, source)
                                    values ($1,$2::date,now(),'self')`, [emp.west, today]), /row-level security/);
    await rejects(as(u.helperEast, `insert into attendance (employee_id, work_date, check_in, source)
                                    values ($1,$2::date,now(),'manual')`, [emp.alpha, today]), /row-level security|duplicate/);
  });

  it("files need the file's read permission; uploaders always see their own", async () => {
    const f = await owner.query(
      `insert into files (region_id, kind, storage_path, original_name, mime, size_bytes, sha256, read_perm, uploaded_by)
       values ($1,'employee_document',$2,$3,'application/pdf',1,'x','employee.documents',$4) returning id`,
      [west, `t/${tag}/doc`, `t-${tag}.pdf`, u.hrWest]);
    const id = f.rows[0].id;
    assert.equal((await as(u.hrWest, `select 1 from files where id = $1`, [id])).length, 1);
    assert.equal((await as(u.hrEast, `select 1 from files where id = $1`, [id])).length, 0);
    assert.equal((await as(u.helperEast, `select 1 from files where id = $1`, [id])).length, 0);
    assert.equal((await as(u.admin, `select 1 from files where id = $1`, [id])).length, 1);
  });
});
