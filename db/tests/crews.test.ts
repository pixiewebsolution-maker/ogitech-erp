// Crews, availability and tasks: region isolation, assignment gates, overlap + override, task state machine.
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
const u = { admin: randomUUID(), mgrE: randomUUID(), adminE: randomUUID(), mgrW: randomUUID(), helperE: randomUUID(), helper2: randomUUID() };
let east = "", west = "", client = "", p1 = "", p2 = "";
const emp: string[] = [];          // east sample employees: emp[0] = helper, emp[1] = helper2, emp[2..] = plain
let empWest = "";
const restoreUsers: [string, string | null][] = [];
const ids: Record<string, string> = {};
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const as = <T>(uid: string | null, sql: string, params: unknown[] = []) => withUser(uid, (tx) => tx.rows<T & pg.QueryResultRow>(sql, params));
async function rejects(p: Promise<unknown>, re: RegExp) { await assert.rejects(p, (e: Error) => re.test(e.message), `expected rejection matching ${re}`); }
async function makeUser(id: string, role: string, regionId: string | null) {
  await owner.query(`insert into "user" (id, name, email, "emailVerified") values ($1,$2,$3,true)`, [id, `T ${role}`, `${id}@test.local`]);
  await owner.query(`insert into profiles (user_id, full_name) values ($1,$2)`, [id, `T ${role} ${tag}`]);
  await owner.query(`insert into user_roles (user_id, role_id, region_id) select $1, id, $3 from roles where key = $2`, [id, role, regionId]);
}
const addMember = (uid: string, crew: string, employee: string, from: number, to: number, role = "Technician", override?: string) =>
  as<{ id: string }>(uid, `insert into crew_members (crew_id, employee_id, project_role, period, override_reason) values ($1,$2,$3,daterange($4::date,$5::date,'[]'),$6) returning id`,
    [crew, employee, role, day(from), day(to), override ?? null]);

before(async () => {
  await owner.connect();
  east = (await owner.query(`select id from regions where code='REG-005'`)).rows[0].id;
  west = (await owner.query(`select id from regions where code='REG-002'`)).rows[0].id;
  const rows = (await owner.query(`select id, user_id from employees e where region_id=$1 and is_sample and status='active' and not exists (select 1 from crew_members m where m.employee_id = e.id and m.released_at is null) order by employee_no limit 6`, [east])).rows;
  for (const r of rows) emp.push(r.id);
  empWest = (await owner.query(`select id from employees where region_id=$1 and is_sample and status='active' limit 1`, [west])).rows[0].id;
  await makeUser(u.admin, "super_admin", null);
  await makeUser(u.mgrE, "branch_manager", east);
  await makeUser(u.adminE, "branch_admin", east);
  await makeUser(u.mgrW, "branch_manager", west);
  await makeUser(u.helperE, "field_helper", east);
  await makeUser(u.helper2, "field_helper", east);
  // link the two helper test users to two sample employees (restored afterwards)
  for (const [i, uid] of [[0, u.helperE], [1, u.helper2]] as const) {
    restoreUsers.push([rows[i].id, rows[i].user_id]);
    await owner.query(`update employees set user_id = null where id = $1`, [rows[i].id]);
    await owner.query(`update employees set user_id = $2 where id = $1`, [rows[i].id, uid]);
  }
  client = (await owner.query(`insert into clients (name, is_sample, region_id) values ($1, true, $2) returning id`, [`Crew client ${tag}`, east])).rows[0].id;
  const mk = async (n: string) => (await owner.query(
    `insert into projects (project_code, client_id, region_id, title, primary_service_code, status, is_sample) values ($1,$2,$3,$4,'NDT-002','planning',true) returning id`,
    [`NDT-002-TEST-${tag}-${n}`, client, east, `Crew project ${n}`])).rows[0].id as string;
  p1 = await mk("A"); p2 = await mk("B");
  await owner.query(`insert into project_services (project_id, line_no, service_code, description) values ($1,1,'NDT-002','UT thickness')`, [p1]);
});

after(async () => {
  try {
    await owner.query(`delete from tasks where project_id = any($1)`, [[p1, p2]]);
    await owner.query(`delete from crew_members where project_id = any($1)`, [[p1, p2]]);
    await owner.query(`delete from crews where project_id = any($1)`, [[p1, p2]]);
    await owner.query(`delete from projects where id = any($1)`, [[p1, p2]]);
    await owner.query(`delete from clients where id = $1`, [client]);
    await owner.query(`update employees set status = 'active' where id = any($1)`, [emp]);
    for (const [id] of restoreUsers) await owner.query(`update employees set user_id = null where id = $1`, [id]);
    for (const [id, uid] of restoreUsers) if (uid) await owner.query(`update employees set user_id = $2 where id = $1`, [id, uid]);
    await owner.query(`delete from notifications where user_id = any($1)`, [Object.values(u)]);
    await owner.query(`delete from "user" where id = any($1)`, [Object.values(u)]);
  } finally { await owner.end(); await pool.end(); }
});

describe("crews", () => {
  it("are created by the region's managers, read by field staff, invisible to other regions", async () => {
    ids.crew = (await as<{ id: string }>(u.mgrE, `insert into crews (project_id, name) values ($1,'Crew 1') returning id`, [p1]))[0].id;
    ids.crew2 = (await as<{ id: string }>(u.adminE, `insert into crews (project_id, name) values ($1,'Crew 2') returning id`, [p2]))[0].id;
    assert.equal((await as(u.helperE, `select 1 from crews where id = $1`, [ids.crew])).length, 1);
    assert.equal((await as(u.mgrW, `select 1 from crews where id = $1`, [ids.crew])).length, 0);
    await rejects(as(u.helperE, `insert into crews (project_id, name) values ($1,'Sneaky')`, [p1]), /row-level security/);
    await rejects(as(u.mgrW, `insert into crews (project_id, name) values ($1,'Foreign')`, [p1]), /row-level security|unknown project/);
    await rejects(as(u.mgrE, `insert into crews (project_id, name) values ($1,'Crew 1')`, [p1]), /duplicate key/);
  });
});

describe("assigning people", () => {
  it("refuses other regions, inactive staff and a second team leader", async () => {
    await rejects(addMember(u.mgrE, ids.crew, empWest, 1, 5), /another region/);
    await owner.query(`update employees set status = 'on_leave' where id = $1`, [emp[3]]);
    await rejects(addMember(u.mgrE, ids.crew, emp[3], 1, 5), /not active/);
    await owner.query(`update employees set status = 'active' where id = $1`, [emp[3]]);
    ids.m1 = (await addMember(u.mgrE, ids.crew, emp[0], 1, 10, "Team leader"))[0].id;
    await rejects(addMember(u.mgrE, ids.crew, emp[2], 1, 10, "Team leader"), /duplicate key|one_leader/);
    await addMember(u.mgrE, ids.crew, emp[1], 1, 10, "Helper");
    await rejects(as(u.mgrE, `insert into crew_members (crew_id, employee_id, project_role, period) values ($1,$2,'Helper','empty')`, [ids.crew, emp[4]]), /check constraint|violates/);
  });

  it("never double-books: overlap is refused with the clashing project, and only a manager can override with a reason", async () => {
    await rejects(addMember(u.mgrE, ids.crew2, emp[0], 5, 15), new RegExp(`already assigned to NDT-002-TEST-${tag}-A`));
    await rejects(addMember(u.mgrE, ids.crew2, emp[0], 5, 15, "Helper", "no"), /already assigned/);
    await rejects(addMember(u.adminE, ids.crew2, emp[0], 5, 15, "Helper", "Urgent shutdown cover"), /only a manager may authorise/);
    const ov = await as<{ id: string; override_by: string }>(u.mgrE, `insert into crew_members (crew_id, employee_id, project_role, period, override_reason) values ($1,$2,'Helper',daterange($3::date,$4::date,'[]'),'Urgent shutdown cover') returning id, override_by`,
      [ids.crew2, emp[0], day(5), day(15)]);
    assert.equal(ov[0].override_by, u.mgrE);
    // back-to-back dates are fine and carry no override
    const free = await as<{ override_by: string | null }>(u.mgrE, `insert into crew_members (crew_id, employee_id, project_role, period, override_reason) values ($1,$2,'Helper',daterange($3::date,$4::date,'[]'),'not needed') returning override_by`,
      [ids.crew2, emp[2], day(1), day(3)]);
    assert.equal(free[0].override_by, null);
    await addMember(u.mgrE, ids.crew2, emp[1], 11, 20);
  });

  it("an assignment cannot be moved, releasing frees the dates, and crews freeze when the project closes", async () => {
    await rejects(as(u.mgrE, `update crew_members set period = daterange($2::date,$3::date,'[]') where id = $1`, [ids.m1, day(20), day(30)]), /cannot be moved/);
    await as(u.mgrE, `update crew_members set released_at = now() where id = $1`, [ids.m1]);
    await addMember(u.mgrE, ids.crew, emp[0], 1, 4, "Team leader");     // leader slot and dates are free again
    await owner.query(`update projects set status = 'cancelled' where id = $1`, [p2]);
    await rejects(addMember(u.mgrE, ids.crew2, emp[4], 1, 2), /planning or in progress/);
    await rejects(as(u.mgrE, `insert into crews (project_id, name) values ($1,'Late')`, [p2]), /planning or in progress/);
  });

  it("tells the person they were assigned", async () => {
    const n = await as<{ title: string }>(u.helperE, `select title from notifications where type = 'crew.assigned'`);
    assert.ok(n.length >= 1);
    assert.match(n[0].title, /NDT-002-TEST/);
  });
});

describe("tasks", () => {
  it("go only to an active crew member of the project", async () => {
    await rejects(as(u.mgrE, `insert into tasks (project_id, line_no, title, assignee_id, due_on) values ($1,1,'Thickness survey',$2,$3)`, [p1, emp[4], day(2)]), /not in a crew/);
    await rejects(as(u.mgrE, `insert into tasks (project_id, line_no, title, assignee_id, due_on) values ($1,1,'Thickness survey',$2,$3)`, [p1, emp[1], day(60)]), /on the due date/);
    await rejects(as(u.helperE, `insert into tasks (project_id, line_no, title, assignee_id) values ($1,1,'Self assigned',$2)`, [p1, emp[0]]), /row-level security/);
    ids.task = (await as<{ id: string }>(u.mgrE, `insert into tasks (project_id, line_no, title, instructions, assignee_id, due_on) values ($1,1,'Thickness survey','Shell courses 1 to 4',$2,$3) returning id`, [p1, emp[0], day(2)]))[0].id;
    assert.equal((await as(u.helperE, `select 1 from tasks where id = $1`, [ids.task])).length, 1);
    assert.equal((await as(u.helper2, `select 1 from tasks where id = $1`, [ids.task])).length, 0);     // someone else's task
    assert.equal((await as(u.mgrW, `select 1 from tasks where id = $1`, [ids.task])).length, 0);
    assert.ok((await as(u.helperE, `select 1 from notifications where type = 'task.assigned'`)).length >= 1);
  });

  it("the assignee moves it step by step; nobody else can, and only managers cancel or edit", async () => {
    await rejects(as(u.helperE, `update tasks set status = 'in_progress' where id = $1`, [ids.task]), /cannot move from assigned to in_progress/);
    const other = await withUser(u.helper2, (tx) => tx.client.query(`update tasks set status = 'accepted' where id = $1`, [ids.task]));
    assert.equal(other.rowCount, 0);
    await as(u.helperE, `update tasks set status = 'accepted' where id = $1`, [ids.task]);
    await as(u.helperE, `update tasks set status = 'in_progress' where id = $1`, [ids.task]);
    await rejects(as(u.helperE, `update tasks set status = 'completed' where id = $1`, [ids.task]), /completion note/);
    await rejects(as(u.helperE, `update tasks set title = 'Renamed' where id = $1`, [ids.task]), /only a manager can edit/);
    await rejects(as(u.helperE, `update tasks set status = 'cancelled' where id = $1`, [ids.task]), /only a manager can cancel/);
    await rejects(as(u.helperE, `update tasks set assignee_id = $2 where id = $1`, [ids.task, emp[1]]), /cannot be moved or reassigned/);
    const done = await as<{ completed_at: Date | null }>(u.helperE, `update tasks set status = 'completed', completion_note = '48 points measured, all above minimum' where id = $1 returning completed_at`, [ids.task]);
    assert.ok(done[0].completed_at);
    await rejects(as(u.mgrE, `update tasks set status = 'cancelled' where id = $1`, [ids.task]), /task cannot be changed/);
    await rejects(as(u.helperE, `update tasks set completion_note = 'changed' where id = $1`, [ids.task]), /task cannot be changed/);
  });

  it("a manager can cancel an open task", async () => {
    const t = (await as<{ id: string }>(u.mgrE, `insert into tasks (project_id, title, assignee_id) values ($1,'Stand-by',$2) returning id`, [p1, emp[1]]))[0].id;
    await as(u.mgrE, `update tasks set status = 'cancelled' where id = $1`, [t]);
    assert.equal((await as<{ status: string }>(u.mgrE, `select status from tasks where id = $1`, [t]))[0].status, "cancelled");
  });
});
