// Quotation -> project -> documents -> invoice -> payment chain: authorisation and business rules.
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
const u = { admin: randomUUID(), acc: randomUUID(), mgrE: randomUUID(), mgrW: randomUUID(), ca: randomUUID(), cb: randomUUID() };
let east = "", west = "", clientA = "", clientB = "", managerEmp = "", rfq = "", quote = "", project = "", invoice = "";

const as = <T>(uid: string | null, sql: string, params: unknown[] = []) => withUser(uid, (tx) => tx.rows<T & pg.QueryResultRow>(sql, params));
async function rejects(p: Promise<unknown>, re: RegExp) { await assert.rejects(p, (e: Error) => re.test(e.message), `expected rejection matching ${re}`); }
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

before(async () => {
  await owner.connect();
  east = (await owner.query(`select id from regions where code='REG-001'`)).rows[0].id;
  west = (await owner.query(`select id from regions where code='REG-002'`)).rows[0].id;
  managerEmp = (await owner.query(`select e.id from employees e join designations d on d.id = e.designation_id where e.region_id = $1 and d.name = 'Branch Manager' and e.status = 'active' order by e.employee_no limit 1`, [east])).rows[0].id;
  await makeUser(u.admin, "super_admin", null);
  await makeUser(u.acc, "accounts_officer", null);
  await makeUser(u.mgrE, "branch_manager", east);
  await makeUser(u.mgrW, "branch_manager", west);
  await makeUser(u.ca, null, null);
  await makeUser(u.cb, null, null);
  clientA = await makeClient(`Comm A ${tag}`, u.ca);
  clientB = await makeClient(`Comm B ${tag}`, u.cb);
  rfq = (await owner.query(`insert into rfqs (client_id, submitted_by, title, site_location) values ($1,$2,$3,'Jubail') returning id`, [clientA, u.ca, `Comm RFQ ${tag}`])).rows[0].id;
  await owner.query(`update rfqs set status = 'under_review' where id = $1`, [rfq]);
  await owner.query(`update rfqs set status = 'assigned', assigned_region_id = $2, assigned_manager_id = $3 where id = $1`, [rfq, east, managerEmp]);
});

after(async () => {
  try {
    await owner.query(`delete from payment_notices where client_id = any($1)`, [[clientA, clientB]]);
    await owner.query(`delete from payments where invoice_id in (select id from invoices where client_id = any($1))`, [[clientA, clientB]]);
    await owner.query(`delete from invoices where client_id = any($1)`, [[clientA, clientB]]);
    await owner.query(`delete from projects where client_id = any($1)`, [[clientA, clientB]]);
    await owner.query(`delete from files where original_name like $1`, [`t-${tag}%`]);
    await owner.query(`delete from quotations where client_id = any($1)`, [[clientA, clientB]]);
    await owner.query(`delete from rfqs where client_id = any($1)`, [[clientA, clientB]]);
    await owner.query(`delete from clients where id = any($1)`, [[clientA, clientB]]);
    await owner.query(`delete from "user" where id = any($1)`, [Object.values(u)]);
  } finally {
    await owner.end();
    await pool.end();
  }
});

describe("quotation", () => {
  it("only the assigned region's manager can start a quotation, and it moves the RFQ to estimation", async () => {
    await rejects(as(u.mgrW, `insert into quotations (rfq_id) values ($1)`, [rfq]), /row-level security/);
    await rejects(as(u.ca, `insert into quotations (rfq_id) values ($1)`, [rfq]), /row-level security/);
    quote = (await as<{ id: string }>(u.mgrE, `insert into quotations (rfq_id) values ($1) returning id`, [rfq]))[0].id;
    assert.equal((await as<{ status: string }>(u.admin, `select status from rfqs where id = $1`, [rfq]))[0].status, "in_estimation");
    assert.equal((await as(u.ca, `select 1 from quotations where id = $1`, [quote])).length, 0);     // clients never see drafts
    assert.equal((await as(u.mgrW, `select 1 from quotations where id = $1`, [quote])).length, 0);
  });

  it("totals follow the lines with 15% VAT", async () => {
    await as(u.mgrE, `insert into quotation_items (quotation_id, line_no, service_code, description, qty, unit_price) values ($1,1,'NDT-003','PAUT of 24 welds',2,1000.50)`, [quote]);
    await as(u.mgrE, `insert into quotation_items (quotation_id, line_no, description, qty, unit, unit_price) values ($1,2,'Mobilisation',1,'lot',500)`, [quote]);
    const q = (await as<{ subtotal: string; vat_amount: string; total: string }>(u.mgrE, `select subtotal, vat_amount, total from quotations where id = $1`, [quote]))[0];
    assert.deepEqual([q.subtotal, q.vat_amount, q.total], ["2501.00", "375.15", "2876.15"]);
  });

  it("cannot be submitted without a validity date; then it locks", async () => {
    await rejects(as(u.mgrE, `update quotations set status = 'pending_approval' where id = $1`, [quote]), /validity date/);
    await as(u.mgrE, `update quotations set valid_until = current_date + 30, terms = 'Payment 30 days' where id = $1`, [quote]);
    await as(u.mgrE, `update quotations set status = 'pending_approval' where id = $1`, [quote]);
    await rejects(as(u.mgrE, `insert into quotation_items (quotation_id, line_no, description, qty, unit_price) values ($1,3,'Late extra',1,1)`, [quote]), /locked/);
    await rejects(as(u.mgrE, `update quotations set status = 'sent' where id = $1`, [quote]), /only Head Office/);
  });

  it("Head Office issues it; the client then sees it, and cannot alter its terms", async () => {
    await as(u.admin, `update quotations set status = 'sent' where id = $1`, [quote]);
    assert.equal((await as<{ status: string }>(u.admin, `select status from rfqs where id = $1`, [rfq]))[0].status, "quoted");
    assert.equal((await as(u.ca, `select 1 from quotations where id = $1`, [quote])).length, 1);
    assert.equal((await as(u.cb, `select 1 from quotations where id = $1`, [quote])).length, 0);
    await rejects(as(u.ca, `update quotations set status = 'accepted', total = 1 where id = $1`, [quote]), /cannot change the terms/);
  });

  it("acceptance creates the project with the service code as its code name", async () => {
    await as(u.ca, `update quotations set status = 'accepted', decision_note = 'PO 4500123' where id = $1`, [quote]);
    const p = (await as<{ id: string; project_code: string; status: string; primary_service_code: string }>(u.admin, `select id, project_code, status, primary_service_code from projects where quotation_id = $1`, [quote]))[0];
    assert.match(p.project_code, /^NDT-003-R1-\d{2}-\d{4}$/);
    assert.equal(p.primary_service_code, "NDT-003");
    assert.equal(p.status, "planning");
    project = p.id;
    assert.equal((await as<{ status: string }>(u.admin, `select status from rfqs where id = $1`, [rfq]))[0].status, "accepted");
    assert.equal((await as(u.ca, `select 1 from projects where id = $1`, [project])).length, 1);
    assert.equal((await as(u.cb, `select 1 from projects where id = $1`, [project])).length, 0);
    assert.equal((await as(u.mgrW, `select 1 from projects where id = $1`, [project])).length, 0);
    const again = await withUser(u.ca, (tx) => tx.client.query(`update quotations set status = 'rejected' where id = $1`, [quote]));
    assert.equal(again.rowCount, 0);          // a decided quotation is out of the client's reach
  });
});

describe("project and documents", () => {
  it("follows the allowed status path and keeps its identity", async () => {
    await rejects(as(u.mgrE, `update projects set status = 'completed' where id = $1`, [project]), /cannot move from planning to completed/);
    await rejects(as(u.mgrE, `update projects set project_code = 'X' where id = $1`, [project]), /immutable/);
    await as(u.mgrE, `update projects set status = 'in_progress', start_date = current_date where id = $1`, [project]);
    await rejects(as(u.mgrE, `update projects set invoice_requested_at = now() where id = $1`, [project]), /completion must be verified/);
    await rejects(as(u.mgrW, `update projects set status = 'on_hold' where id = $1`, [project]).then((r) => { if (!r.length) throw new Error("row-level security (no rows)"); return r; }), /row-level security/);
  });

  it("clients see only released documents", async () => {
    const f = await owner.query(
      `insert into files (region_id, kind, storage_path, original_name, mime, size_bytes, sha256, read_perm, uploaded_by)
       values ($1,'project_document',$2,$3,'application/pdf',1,'x','project.read',$4) returning id`, [east, `t/${tag}/r`, `t-${tag}.pdf`, u.mgrE]);
    const doc = (await as<{ id: string }>(u.mgrE, `insert into project_documents (project_id, kind, title, file_id) values ($1,'report','Inspection report',$2) returning id`, [project, f.rows[0].id]))[0].id;
    assert.equal((await as(u.ca, `select 1 from project_documents where id = $1`, [doc])).length, 0);
    assert.equal((await as(u.ca, `select 1 from files where id = $1`, [f.rows[0].id])).length, 0);
    await as(u.mgrE, `update project_documents set released = true where id = $1`, [doc]);
    assert.equal((await as(u.ca, `select 1 from project_documents where id = $1`, [doc])).length, 1);
    assert.equal((await as(u.ca, `select 1 from files where id = $1`, [f.rows[0].id])).length, 1);
    assert.equal((await as(u.cb, `select 1 from files where id = $1`, [f.rows[0].id])).length, 0);
  });
});

describe("invoice and payment", () => {
  it("Accounts can invoice only after the manager verifies completion and requests it", async () => {
    await rejects(as(u.acc, `insert into invoices (project_id) values ($1)`, [project]), /verify completion/);
    await as(u.mgrE, `update projects set status = 'work_completed' where id = $1`, [project]);
    await rejects(as(u.acc, `insert into invoices (project_id) values ($1)`, [project]), /verify completion/);
    await as(u.mgrE, `update projects set invoice_requested_at = now() where id = $1`, [project]);
    await rejects(as(u.mgrE, `insert into invoices (project_id) values ($1)`, [project]), /row-level security/);       // managers never create invoices
    invoice = (await as<{ id: string }>(u.acc, `insert into invoices (project_id) values ($1) returning id`, [project]))[0].id;
    await as(u.acc, `insert into invoice_items (invoice_id, line_no, description, qty, unit_price) values ($1,1,'PAUT of 24 welds',2,1000)`, [invoice]);
    const i = (await as<{ total: string; status: string }>(u.acc, `select total, status from invoices where id = $1`, [invoice]))[0];
    assert.deepEqual([i.total, i.status], ["2300.00", "draft"]);
  });

  it("is invisible to the client until issued; issuing needs a due date", async () => {
    assert.equal((await as(u.ca, `select 1 from invoices where id = $1`, [invoice])).length, 0);
    assert.equal((await as(u.mgrE, `select 1 from invoices where id = $1`, [invoice])).length, 0);
    await rejects(as(u.acc, `update invoices set status = 'issued' where id = $1`, [invoice]), /due date/);
    await as(u.acc, `update invoices set status = 'issued', due_date = current_date + 30 where id = $1`, [invoice]);
    assert.equal((await as(u.ca, `select 1 from invoices where id = $1`, [invoice])).length, 1);
    assert.equal((await as(u.cb, `select 1 from invoices where id = $1`, [invoice])).length, 0);
    assert.equal((await as(u.mgrE, `select 1 from invoices where id = $1`, [invoice])).length, 1);     // region sees status
    assert.equal((await as(u.mgrW, `select 1 from invoices where id = $1`, [invoice])).length, 0);
    await rejects(as(u.acc, `update invoices set total = 1 where id = $1`, [invoice]), /cannot be edited/);
  });

  it("payments are limited to the balance, numbered, and drive the status", async () => {
    await rejects(as(u.mgrE, `insert into payments (invoice_id, amount, method, received_on) values ($1,100,'cash',current_date)`, [invoice]), /row-level security/);
    await rejects(as(u.acc, `insert into payments (invoice_id, amount, method, received_on) values ($1,9999,'bank_transfer',current_date)`, [invoice]), /exceeds the outstanding/);
    await as(u.acc, `insert into payments (invoice_id, amount, method, reference, received_on) values ($1,1000,'bank_transfer','TRF-1',current_date)`, [invoice]);
    assert.equal((await as<{ status: string }>(u.acc, `select status from invoices where id = $1`, [invoice]))[0].status, "partially_paid");
    await as(u.acc, `insert into payments (invoice_id, amount, method, reference, received_on) values ($1,1300,'bank_transfer','TRF-2',current_date)`, [invoice]);
    const i = (await as<{ status: string; paid_amount: string }>(u.acc, `select status, paid_amount from invoices where id = $1`, [invoice]))[0];
    assert.deepEqual([i.status, i.paid_amount], ["paid", "2300.00"]);
    const rc = await as<{ receipt_no: string }>(u.acc, `select receipt_no from payments where invoice_id = $1 order by created_at`, [invoice]);
    assert.ok(rc.every((r) => /^RCT-\d{2}-\d{4}$/.test(r.receipt_no)) && rc[0].receipt_no !== rc[1].receipt_no);
    // the region sees paid status but not payment detail; the client sees their own payments
    assert.equal((await as(u.mgrE, `select 1 from payments`)).length, 0);
    assert.equal((await as(u.ca, `select 1 from payments where invoice_id = $1`, [invoice])).length, 2);
    assert.equal((await as(u.cb, `select 1 from payments where invoice_id = $1`, [invoice])).length, 0);
    await rejects(as(u.acc, `update invoices set status = 'void' where id = $1`, [invoice]), /cannot change status/);
  });

  it("clients can notify a payment only on their own open invoices", async () => {
    // a second invoice to notify against
    const inv2 = (await owner.query(
      `insert into invoices (project_id, status, issue_date, due_date, subtotal, vat_amount, total) values ($1,'draft',null,null,0,0,0) returning id`, [project])).rows[0].id;
    await owner.query(`insert into invoice_items (invoice_id, line_no, description, qty, unit_price) values ($1,1,'Extra',1,500)`, [inv2]);
    await owner.query(`update invoices set status = 'issued', due_date = current_date + 10 where id = $1`, [inv2]);
    await as(u.ca, `insert into payment_notices (invoice_id, amount, reference, paid_on) values ($1,300,'TRF-99',current_date) returning id`, [inv2]);
    await rejects(as(u.cb, `insert into payment_notices (invoice_id, amount, reference, paid_on) values ($1,300,'TRF-98',current_date)`, [inv2]), /row-level security/);
    await rejects(as(u.ca, `insert into payment_notices (invoice_id, amount, reference, paid_on) values ($1,99999,'TRF-97',current_date)`, [inv2]), /exceeds the outstanding/);
    assert.equal((await as(u.acc, `select 1 from payment_notices where invoice_id = $1`, [inv2])).length, 1);
    assert.equal((await as(u.cb, `select 1 from payment_notices where invoice_id = $1`, [inv2])).length, 0);
    await owner.query(`delete from payment_notices where invoice_id = $1`, [inv2]);
    await owner.query(`delete from invoices where id = $1`, [inv2]);
  });
});
