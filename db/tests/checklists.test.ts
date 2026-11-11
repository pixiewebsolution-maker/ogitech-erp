// Checklists, evidence and reports: template lifecycle, snapshot, answer validation, completion gate, report workflow, client release.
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
const u = { admin: randomUUID(), mgrE: randomUUID(), qaE: randomUUID(), qaW: randomUUID(), tech: randomUUID(), tech2: randomUUID(), helper: randomUUID(), client: randomUUID() };
let east = "", client = "", project = "", clientContact = "";
const emps: string[] = [];
const restore: [string, string | null][] = [];
const ids: Record<string, string> = {};
const items: Record<string, string> = {};
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const as = <T>(uid: string | null, sql: string, params: unknown[] = []) => withUser(uid, (tx) => tx.rows<T & pg.QueryResultRow>(sql, params));
async function rejects(p: Promise<unknown>, re: RegExp) { await assert.rejects(p, (e: Error) => re.test(e.message), `expected rejection matching ${re}`); }
async function makeUser(id: string, role: string | null, regionId: string | null) {
  await owner.query(`insert into "user" (id, name, email, "emailVerified") values ($1,$2,$3,true)`, [id, `T ${role}`, `${id}@test.local`]);
  await owner.query(`insert into profiles (user_id, full_name) values ($1,$2)`, [id, `T ${role} ${tag}`]);
  if (role) await owner.query(`insert into user_roles (user_id, role_id, region_id) select $1, id, $3 from roles where key = $2`, [id, role, regionId]);
}
async function fileRow(uploader: string | null) {
  return (await owner.query(
    `insert into files (region_id, kind, storage_path, original_name, mime, size_bytes, sha256, read_perm, uploaded_by) values ($1,'evidence',$2,'p.png','image/png',10,'x','report.read',$3) returning id`,
    [east, `test/${tag}/${randomUUID()}.png`, uploader])).rows[0].id as string;
}
const photo = async (uid: string, task: string, item: string | null = null, phase = "during") =>
  as(uid, `insert into evidence (task_id, item_id, file_id, phase, caption) values ($1,$2,$3,$4,'Test photo')`, [task, item, await fileRow(uid), phase]);
const answer = (uid: string, instance: string, item: string, value: string, remarks: string | null = null) =>
  as(uid, `insert into checklist_responses (instance_id, item_id, value, remarks) values ($1,$2,$3,$4) on conflict (instance_id, item_id) do update set value = excluded.value, remarks = excluded.remarks returning result`, [instance, item, value, remarks]);

before(async () => {
  await owner.connect();
  east = (await owner.query(`select id from regions where code='REG-004'`)).rows[0].id;
  const rows = (await owner.query(`select id, user_id from employees e where region_id=$1 and is_sample and status='active' and not exists (select 1 from crew_members m where m.employee_id = e.id and m.released_at is null) order by employee_no limit 4`, [east])).rows;
  for (const r of rows) emps.push(r.id);
  await makeUser(u.admin, "super_admin", null); await makeUser(u.mgrE, "branch_manager", east);
  await makeUser(u.qaE, "qaqc_engineer", east); await makeUser(u.qaW, "qaqc_engineer", (await owner.query(`select id from regions where code='REG-002'`)).rows[0].id);
  await makeUser(u.tech, "ndt_technician", east); await makeUser(u.tech2, "ndt_technician", east); await makeUser(u.helper, "field_helper", east);
  await makeUser(u.client, null, null);
  for (const [i, uid] of [[0, u.tech], [1, u.tech2], [2, u.helper]] as const) {
    restore.push([rows[i].id, rows[i].user_id]);
    await owner.query(`update employees set user_id = null where id = $1`, [rows[i].id]);
    await owner.query(`update employees set user_id = $2 where id = $1`, [rows[i].id, uid]);
  }
  client = (await owner.query(`insert into clients (name, is_sample, region_id) values ($1, true, $2) returning id`, [`Chk client ${tag}`, east])).rows[0].id;
  clientContact = (await owner.query(`insert into client_contacts (client_id, user_id, full_name, email, is_primary) values ($1,$2,'Test contact',$3,true) returning id`, [client, u.client, `${u.client}@test.local`])).rows[0].id;
  project = (await owner.query(`insert into projects (project_code, client_id, region_id, title, primary_service_code, status, is_sample) values ($1,$2,$3,'Checklist project','NDT-002','planning',true) returning id`, [`NDT-002-TEST-${tag}-C`, client, east])).rows[0].id;
  const crew = (await as<{ id: string }>(u.mgrE, `insert into crews (project_id, name) values ($1,'Crew') returning id`, [project]))[0].id;
  for (const e of emps.slice(0, 3)) await as(u.mgrE, `insert into crew_members (crew_id, employee_id, project_role, period) values ($1,$2,'Technician',daterange($3::date,$4::date,'[]'))`, [crew, e, day(-1), day(30)]);
});

after(async () => {
  try {
    await owner.query(`delete from reports where project_id = $1`, [project]);
    await owner.query(`delete from projects where id = $1`, [project]);     // cascades tasks, crews, instances, responses, evidence
    await owner.query(`delete from files where storage_path like $1`, [`test/${tag}/%`]);
    await owner.query(`delete from checklist_templates where name like $1`, [`T-${tag}%`]);
    await owner.query(`delete from client_contacts where id = $1`, [clientContact]);
    await owner.query(`delete from clients where id = $1`, [client]);
    for (const [id] of restore) await owner.query(`update employees set user_id = null where id = $1`, [id]);
    for (const [id, uid] of restore) if (uid) await owner.query(`update employees set user_id = $2 where id = $1`, [id, uid]);
    await owner.query(`delete from notifications where user_id = any($1)`, [Object.values(u)]);
    await owner.query(`delete from "user" where id = any($1)`, [Object.values(u)]);
  } finally { await owner.end(); await pool.end(); }
});

describe("checklist templates", () => {
  it("are written by QA and Head Office, hidden as drafts from field staff, and frozen once approved", async () => {
    ids.tpl = (await as<{ id: string }>(u.qaE, `insert into checklist_templates (name, description) values ($1,'Test') returning id`, [`T-${tag} inspection`]))[0].id;
    await rejects(as(u.tech, `insert into checklist_templates (name) values ($1)`, [`T-${tag} sneaky`]), /row-level security/);
    assert.equal((await as(u.tech, `select 1 from checklist_templates where id = $1`, [ids.tpl])).length, 0);       // drafts are private
    await rejects(as(u.qaE, `update checklist_templates set status = 'approved' where id = $1`, [ids.tpl]), /at least one item/);
    const add = async (o: Record<string, unknown>) => (await as<{ id: string }>(u.qaE,
      `insert into checklist_items (template_id, sort_order, section, label, type, unit, min_value, max_value, options, required) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
      [ids.tpl, o.sort, o.section ?? "General", o.label, o.type, o.unit ?? null, o.min ?? null, o.max ?? null, o.options ?? null, o.required ?? true]))[0].id;
    items.safe = await add({ sort: 1, label: "Work permit in place", type: "check" });
    items.cal = await add({ sort: 2, label: "Instrument calibration valid", type: "pass_fail" });
    items.thk = await add({ sort: 3, label: "Wall thickness at point 1", type: "measurement", unit: "mm", min: 6, max: 12 });
    items.cond = await add({ sort: 4, label: "Surface condition", type: "select", options: ["Clean", "Light rust", "Heavy scale"] });
    items.note = await add({ sort: 5, label: "General remarks", type: "text", required: false });
    items.pic = await add({ sort: 6, label: "Photo of the inspected area", type: "photo" });
    await rejects(as(u.qaE, `insert into checklist_items (template_id, label, type, options) values ($1,'Pick one','select',array['only'])`, [ids.tpl]), /check constraint|violates/);
    await as(u.qaE, `update checklist_templates set status = 'approved' where id = $1`, [ids.tpl]);
    await rejects(as(u.qaE, `insert into checklist_items (template_id, label, type) values ($1,'Late item','check')`, [ids.tpl]), /cannot be edited/);
    await rejects(as(u.qaE, `delete from checklist_items where id = $1`, [items.safe]), /cannot be edited/);
    await rejects(as(u.qaE, `update checklist_templates set name = 'T-renamed' where id = $1`, [ids.tpl]), /cannot be renamed/);
    assert.equal((await as(u.tech, `select 1 from checklist_templates where id = $1`, [ids.tpl])).length, 1);        // approved: everyone signed in can read
    assert.equal((await as(u.tech, `select 1 from checklist_items where template_id = $1`, [ids.tpl])).length, 6);
    await rejects(as(u.mgrE, `insert into checklist_templates (name) values ($1)`, [`T-${tag} mgr`]), /row-level security/);
  });
});

describe("a task with a checklist", () => {
  it("needs an approved checklist and keeps its own snapshot", async () => {
    const draft = (await as<{ id: string }>(u.qaE, `insert into checklist_templates (name) values ($1) returning id`, [`T-${tag} draft`]))[0].id;
    await rejects(as(u.mgrE, `insert into tasks (project_id, title, assignee_id, template_id) values ($1,'Inspect',$2,$3)`, [project, emps[0], draft]), /approved checklist/);
    ids.task = (await as<{ id: string }>(u.mgrE, `insert into tasks (project_id, title, assignee_id, due_on, template_id) values ($1,'Thickness inspection',$2,$3,$4) returning id`, [project, emps[0], day(3), ids.tpl]))[0].id;
    const inst = await as<{ id: string; template_name: string; n: number }>(u.tech, `select id, template_name, jsonb_array_length(snapshot) as n from checklist_instances where task_id = $1`, [ids.task]);
    assert.equal(inst[0].n, 6);
    ids.inst = inst[0].id;
    assert.equal((await as(u.tech2, `select 1 from checklist_instances where id = $1`, [ids.inst])).length, 0);
  });

  it("validates answers by type and computes pass / fail itself", async () => {
    await rejects(answer(u.tech, ids.inst, items.safe, "yes"), /accept the task/);
    await as(u.tech, `update tasks set status = 'accepted' where id = $1`, [ids.task]);
    await as(u.tech, `update tasks set status = 'in_progress' where id = $1`, [ids.task]);
    assert.equal((await answer(u.tech, ids.inst, items.safe, "yes"))[0].result, "pass");
    await rejects(answer(u.tech, ids.inst, items.safe, "maybe"), /yes or no/);
    assert.equal((await answer(u.tech, ids.inst, items.thk, "8.4"))[0].result, "pass");
    await rejects(answer(u.tech, ids.inst, items.thk, "4.1"), /explain a failed item/);
    assert.equal((await answer(u.tech, ids.inst, items.thk, "4.1", "Below minimum on the east side"))[0].result, "fail");
    await rejects(answer(u.tech, ids.inst, items.thk, "thick"), /as a number/);
    await rejects(answer(u.tech, ids.inst, items.cond, "Rusty"), /listed options/);
    assert.equal((await answer(u.tech, ids.inst, items.cond, "Light rust"))[0].result, null);
    await rejects(answer(u.tech, ids.inst, items.pic, "x"), /uploading a photo/);
    await rejects(answer(u.tech, ids.inst, randomUUID(), "yes"), /not on the checklist/);
    await rejects(answer(u.tech2, ids.inst, items.cal, "pass"), /row-level security/);                              // someone else's checklist
    await rejects(answer(u.qaE, ids.inst, items.cal, "pass"), /row-level security/);                                // QA reviews, never answers
    assert.equal((await as(u.qaE, `select 1 from checklist_responses where instance_id = $1`, [ids.inst])).length, 3);
    assert.equal((await as(u.qaW, `select 1 from checklist_responses where instance_id = $1`, [ids.inst])).length, 0);
  });

  it("cannot be completed until required answers and photos exist", async () => {
    await rejects(as(u.tech, `update tasks set status = 'completed', completion_note = 'Done and dusted' where id = $1`, [ids.task]), /1 required item still to answer/);
    await answer(u.tech, ids.inst, items.cal, "pass");
    await rejects(as(u.tech, `update tasks set status = 'completed', completion_note = 'Done and dusted' where id = $1`, [ids.task]), /photo is required for "Photo of the inspected area"/);
    await rejects(photo(u.tech2, ids.task), /row-level security/);
    await photo(u.tech, ids.task, null, "before");                                                             // a general photo does not satisfy the item
    await rejects(as(u.tech, `update tasks set status = 'completed', completion_note = 'Done and dusted' where id = $1`, [ids.task]), /photo is required/);
    await photo(u.tech, ids.task, items.pic);
    assert.equal((await as(u.mgrE, `select 1 from evidence where task_id = $1`, [ids.task])).length, 2);
    assert.equal((await as(u.tech2, `select 1 from evidence where task_id = $1`, [ids.task])).length, 0);
    const done = await as<{ status: string }>(u.tech, `update tasks set status = 'completed', completion_note = 'Done and dusted' where id = $1 returning status`, [ids.task]);
    assert.equal(done[0].status, "completed");
  });

  it("is closed once completed: no new evidence, no changed answers, no removed photos", async () => {
    await rejects(photo(u.tech, ids.task), /accepted or in progress/);
    await rejects(answer(u.tech, ids.inst, items.safe, "no", "x"), /checklist is closed/);
    await rejects(as(u.mgrE, `delete from evidence where task_id = $1`, [ids.task]), /cannot be removed/);
  });
});

describe("reports", () => {
  it("are prepared by the person who did the work, from a completed task", async () => {
    const open = (await as<{ id: string }>(u.mgrE, `insert into tasks (project_id, title, assignee_id) values ($1,'Not finished',$2) returning id`, [project, emps[1]]))[0].id;
    await rejects(as(u.mgrE, `insert into reports (task_id, title) values ($1,'Too early')`, [open]), /once the task is completed/);
    await rejects(as(u.tech2, `insert into reports (task_id, title) values ($1,'Not mine')`, [ids.task]), /row-level security/);
    await rejects(as(u.helper, `insert into reports (task_id, title) values ($1,'Helper')`, [ids.task]), /row-level security/);
    const r = await as<{ id: string; report_no: string; status: string }>(u.tech, `insert into reports (task_id, title) values ($1,'Thickness inspection report') returning id, report_no, status`, [ids.task]);
    ids.report = r[0].id;
    assert.match(r[0].report_no, /^RPT-R4-\d{2}-\d{4}$/);
    assert.equal(r[0].status, "draft");
    assert.equal((await as(u.tech2, `select 1 from reports where id = $1`, [ids.report])).length, 0);
    // QA/QC cannot read the employee register, so the assignee's name must come through the narrow function
    assert.equal((await as(u.qaE, `select 1 from employees where id = $1`, [emps[0]])).length, 0);
    assert.ok((await as<{ n: string }>(u.qaE, `select app.task_assignee_name($1) as n`, [ids.task]))[0].n.length > 2);
  });

  it("freezes a snapshot when submitted, and QA/QC (not the submitter) approves or rejects with a reason", async () => {
    await rejects(as(u.tech, `update reports set status = 'submitted' where id = $1`, [ids.report]), /write a summary/);
    await as(u.tech, `update reports set summary = 'Thickness survey of the shell, one reading below the minimum.' where id = $1`, [ids.report]);
    await rejects(as(u.tech, `update reports set status = 'approved' where id = $1`, [ids.report]), /cannot move from draft to approved/);
    const sub = await as<{ data: { checklist: { failed: number; items: unknown[] }; evidence: unknown[]; project: { code: string } } }>(u.tech, `update reports set status = 'submitted' where id = $1 returning data`, [ids.report]);
    assert.equal(sub[0].data.checklist.failed, 1);
    assert.equal(sub[0].data.checklist.items.length, 6);
    assert.equal(sub[0].data.evidence.length, 2);
    assert.match(sub[0].data.project.code, /^NDT-002-TEST/);
    await rejects(as(u.tech, `update reports set summary = 'Changed my mind about this one' where id = $1`, [ids.report]), /with QA\/QC/);
    assert.ok((await as(u.qaE, `select 1 from notifications where type = 'report.submitted'`)).length >= 1);
    await rejects(as(u.mgrE, `update reports set status = 'approved' where id = $1`, [ids.report]), /only QA\/QC/);
    assert.equal((await withUser(u.qaW, (tx) => tx.client.query(`update reports set status = 'approved' where id = $1`, [ids.report]))).rowCount, 0);   // another region's QA cannot even see it
    await rejects(as(u.qaE, `update reports set status = 'rejected' where id = $1`, [ids.report]), /say what must be corrected/);
    await as(u.qaE, `update reports set status = 'rejected', review_comment = 'Add the reading location for point 1' where id = $1`, [ids.report]);
    assert.ok((await as(u.tech, `select 1 from notifications where type = 'report.rejected'`)).length >= 1);
    // revise and resubmit: version 2
    await as(u.tech, `update reports set summary = 'Thickness survey of the shell. Point 1 (east side) is below the minimum.' where id = $1`, [ids.report]);
    const re = await as<{ version: number }>(u.tech, `update reports set status = 'submitted' where id = $1 returning version`, [ids.report]);
    assert.equal(re[0].version, 2);
    await as(u.qaE, `update reports set status = 'approved' where id = $1`, [ids.report]);
  });

  it("is immutable once approved, and only an approved report can be released to the client", async () => {
    await rejects(as(u.tech, `update reports set summary = 'Rewriting history after approval' where id = $1`, [ids.report]), /approved report cannot be changed/);
    await rejects(as(u.qaE, `update reports set data = '{}'::jsonb where id = $1`, [ids.report]), /approved report cannot be changed/);
    await rejects(as(u.tech, `update reports set released = true where id = $1`, [ids.report]), /only a manager can release/);
    assert.equal((await as(u.client, `select 1 from reports where id = $1`, [ids.report])).length, 0);               // not released yet
    const fid = (await as<{ file_id: string }>(u.mgrE, `select file_id from evidence where task_id = $1 limit 1`, [ids.task]))[0].file_id;
    assert.equal((await as(u.client, `select 1 from files where id = $1`, [fid])).length, 0);
    await as(u.mgrE, `update reports set released = true where id = $1`, [ids.report]);
    assert.equal((await as(u.client, `select 1 from reports where id = $1`, [ids.report])).length, 1);               // released: the client sees it...
    assert.equal((await as(u.client, `select 1 from files where id = $1`, [fid])).length, 1);                       // ...and its photos
    await as(u.mgrE, `update reports set released = false where id = $1`, [ids.report]);
    assert.equal((await as(u.client, `select 1 from reports where id = $1`, [ids.report])).length, 0);
  });

  it("a draft or rejected report cannot be released", async () => {
    const t2 = (await as<{ id: string }>(u.mgrE, `insert into tasks (project_id, title, assignee_id) values ($1,'Second job',$2) returning id`, [project, emps[1]]))[0].id;
    await as(u.tech2, `update tasks set status = 'accepted' where id = $1`, [t2]);
    await as(u.tech2, `update tasks set status = 'in_progress' where id = $1`, [t2]);
    await as(u.tech2, `update tasks set status = 'completed', completion_note = 'All done here' where id = $1`, [t2]);
    const rid = (await as<{ id: string }>(u.tech2, `insert into reports (task_id, title) values ($1,'Second report') returning id`, [t2]))[0].id;
    await rejects(as(u.mgrE, `update reports set released = true where id = $1`, [rid]), /only an approved report/);
  });
});
