// Demo crews and tasks for the Eastern region's sample projects, created through the real tables and triggers
// (assignment gates, overlap check with a recorded override, task state machine, notifications). Demo only.
// Everything hangs off sample projects, so `db:demo:remove` deletes it with them.
import type pg from "pg";
import { createSampleTemplate, demoChecklist } from "./demo-checklists";
import { regionalEmail } from "./demo-accounts";

export async function seedDemoCrews(c: pg.Client, storageDir: string) {
  const as = (uid: string) => c.query("select set_config('app.user_id', $1, true)", [uid]);
  const user = async (slug: string) => (await c.query(`select id from "user" where email = $1`, [regionalEmail("REG-001", slug)])).rows[0].id as string;
  const emp = async (slug: string) => (await c.query(`select id from employees where email = $1`, [regionalEmail("REG-001", slug)])).rows[0].id as string;
  const project = async (like: string) => (await c.query(`select id, start_date, end_date from projects where is_sample and title ilike $1 limit 1`, [like])).rows[0] as { id: string; start_date: string; end_date: string } | undefined;

  const mgr = await user("branch-manager");
  await as(mgr);
  const tpl = await createSampleTemplate(c);
  const region = (await c.query(`select id, code from regions where code = 'REG-001'`)).rows[0] as { id: string; code: string };
  const x = { c, storageDir, as };
  const crew = async (projectId: string, name: string) => (await c.query(`insert into crews (project_id, name) values ($1,$2) returning id`, [projectId, name])).rows[0].id as string;
  const member = async (crewId: string, slug: string, role: string, from: string | number, to: string | number, responsibility?: string, override?: string) =>
    c.query(`insert into crew_members (crew_id, employee_id, project_role, responsibility, period, override_reason)
             values ($1,$2,$3,$4,daterange(current_date + $5::int, current_date + $6::int, '[]'),$7)`, [crewId, await emp(slug), role, responsibility ?? null, from, to, override ?? null]);

  // Running project: full crew, three tasks at different stages
  const a = await project("Pipeline section A%");
  if (a) {
    const cr = await crew(a.id, "Crew A, day shift");
    await member(cr, "ndt-technician", "Team leader", -9, 5, "PAUT and thickness survey");
    await member(cr, "ndt-helper", "Helper", -9, 5, "Surface preparation and scanner set-up");
    await member(cr, "hse-officer", "HSE officer", -9, 5, "Permits and toolbox talks");
    await member(cr, "qaqc-engineer", "QA/QC", -2, 5, "Record review");
    const task = async (title: string, line: number, slug: string, due: number, instructions: string, template: string | null = null) =>
      (await c.query(`insert into tasks (project_id, line_no, title, assignee_id, due_on, instructions, template_id) values ($1,$2,$3,$4,current_date + $5::int,$6,$7) returning id`, [a.id, line, title, await emp(slug), due, instructions, template])).rows[0].id as string;
    const done = await task("Set up scanner and calibrate on the reference block", 2, "ndt-helper", -7, "Use the reference block in the site store. Record the block ID.", tpl);
    const live = await task("Ultrasonic thickness survey, 320 points", 1, "ndt-technician", 1, "Shell courses 1 to 4, 80 points per course. Mark any reading below the minimum on the shell.", tpl);
    await task("PAUT of 18 butt welds", 2, "ndt-technician", 4, "Weld numbers W-01 to W-18 per the isometric. Scan both sides where access allows.");
    // Completed task: full checklist, photos, then a report that QA approves and the manager releases
    const helperUser = await user("ndt-helper");
    await as(helperUser);
    await c.query(`update tasks set status = 'accepted' where id = $1`, [done]);
    await c.query(`update tasks set status = 'in_progress' where id = $1`, [done]);
    await demoChecklist.answer(x, done, {
      "Work permit in place": ["yes"], "Toolbox talk held before starting": ["yes"], "PPE worn by all crew members": ["pass"],
      "Equipment ID used": ["Scanner SC-0147, reference block RB-3"], "Instrument calibration valid on the day": ["pass"],
      "Wall thickness, point 1": ["8.4"], "Wall thickness, point 2": ["5.8", "Local thinning at the 6 o'clock position; recommend re-inspection in six months"],
      "Surface condition": ["Light rust"], "Overall result": ["pass", "Within limits except one local reading"], "Remarks for the client": ["Access was good; no delays."],
    });
    await demoChecklist.photo(x, done, region.id, region.code, helperUser, [70, 110, 160], "Photo of the equipment and its label", "during", "Scanner and reference block (placeholder photo)");
    await demoChecklist.photo(x, done, region.id, region.code, helperUser, [160, 120, 60], "Photo of the inspected area", "after", "Inspected shell area (placeholder photo)");
    await demoChecklist.photo(x, done, region.id, region.code, helperUser, [90, 140, 100], null, "before", "Site before starting (placeholder photo)");
    await c.query(`update tasks set status = 'completed', completion_note = 'Scanner set up and calibrated on block RB-3. Reading within 0.1 mm.' where id = $1`, [done]);
    await as(mgr);
    const rep = (await c.query(`insert into reports (task_id, title, is_sample) values ($1,'Scanner set-up and calibration record', true) returning id`, [done])).rows[0].id as string;
    await c.query(`update reports set summary = 'The scanner was set up on the reference block and checked against the calibration standard before the survey. One local reading is below the minimum; it is recorded in the checklist with a recommendation.' where id = $1`, [rep]);
    await c.query(`update reports set status = 'submitted' where id = $1`, [rep]);
    await as(await user("qaqc-engineer"));
    await c.query(`update reports set status = 'approved', review_comment = 'Checked against the checklist and photos.' where id = $1`, [rep]);
    await as(mgr);
    await c.query(`update reports set released = true where id = $1`, [rep]);

    // Running task: part-way through its checklist, one photo so far
    const techUser = await user("ndt-technician");
    await as(techUser);
    for (const s2 of ["accepted", "in_progress"]) await c.query(`update tasks set status = $2 where id = $1`, [live, s2]);
    await demoChecklist.answer(x, live, { "Work permit in place": ["yes"], "Toolbox talk held before starting": ["yes"], "PPE worn by all crew members": ["pass"], "Equipment ID used": ["UT gauge TG-0092"] });
    await demoChecklist.photo(x, live, region.id, region.code, techUser, [120, 90, 150], "Photo of the equipment and its label", "during", "Gauge and couplant (placeholder photo)");
    await as(mgr);
  }

  // Planned calibration project; the HSE officer is deliberately double-assigned on one overlapping day with a recorded reason
  const cal = await project("Equipment calibration%");
  if (cal) {
    const cr = await crew(cal.id, "Calibration crew");
    await member(cr, "calibration-technician", "Team leader", 5, 8, "Pressure gauge and transmitter calibration");
    await member(cr, "calibration-helper", "Helper", 5, 8);
    await member(cr, "hse-officer", "HSE officer", 5, 6, "Site induction", "Needed for the site induction on day one while the pipeline job winds down");
  }

  const ppe = await project("PPE inspection%");
  if (ppe) {
    const cr = await crew(ppe.id, "PPE inspection crew");
    await member(cr, "equipment-tools-ppe-inspector", "Team leader", 13, 15, "Harness, lanyard and respirator inspection");
    await member(cr, "lifting-equipment-inspector", "Inspector", 13, 15);
  }

  const b = await project("Pipeline section B%");
  if (b) {
    const cr = await crew(b.id, "Section B crew");
    await member(cr, "ndt-technician", "Team leader", 18, 20, "MPI and liquid penetrant");
    await member(cr, "ndt-helper", "Helper", 18, 20);
  }
  await as("");
}
