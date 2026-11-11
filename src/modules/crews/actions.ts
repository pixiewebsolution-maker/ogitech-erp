"use server";

import { revalidatePath } from "next/cache";
import { withUser } from "@/lib/db";
import { dbMessage, emptyToNull, fail, fieldErrors, formValues, ok, type ActionState } from "@/lib/actions";
import { fmtDate } from "@/lib/format";
import { requireContext } from "@/lib/session";
import { CREW_MESSAGES, crewSchema, memberSchema, taskSchema } from "./schema";

function message(e: unknown, values?: Record<string, string>): ActionState {
  const msg = e instanceof Error ? e.message : String(e);
  if (/crew_members_one_leader/.test(msg)) return fail("This crew already has a team leader. Release the current one first.", { project_role: "Already taken" }, values);
  if (/crews_project_id_name_key/.test(msg)) return fail("A crew with this name already exists on the project.", { name: "Choose another name" }, values);
  if (/row-level security/i.test(msg)) return fail("You are not allowed to make this change.", undefined, values);
  if (CREW_MESSAGES.test(msg)) return fail((msg.charAt(0).toUpperCase() + msg.slice(1)).replace(/\d{4}-\d{2}-\d{2}/g, (d) => fmtDate(d)), undefined, values);
  return fail(dbMessage(e), undefined, values);
}

/** The project's region code, found through RLS: a project the user cannot see returns nothing. */
async function projectCode(tx: Parameters<Parameters<typeof withUser>[1]>[0], projectId: string) {
  const p = await tx.one<{ code: string }>(`select rg.code from projects p join regions rg on rg.id = p.region_id where p.id = $1`, [projectId]);
  if (!p) throw new Error("row-level security: project not visible");
  return p.code;
}
const refresh = (code: string, projectId: string) => {
  for (const p of [`/r/${code}/projects/${projectId}`, `/r/${code}/crews`, `/r/${code}`, "/me", "/me/tasks"]) revalidatePath(p);
};

export async function createCrew(projectId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = crewSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      const c = await projectCode(tx, projectId);
      await tx.rows(`insert into crews (project_id, name, notes) values ($1,$2,$3)`, [projectId, parsed.data.name, emptyToNull(parsed.data.notes)]);
      return c;
    });
    refresh(code, projectId);
    return ok("Crew created. Add people to it below.");
  } catch (e) { return message(e, values); }
}

export async function deleteCrew(projectId: string, crewId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      const c = await projectCode(tx, projectId);
      const used = await tx.one<{ n: string }>(`select count(*)::text as n from crew_members where crew_id = $1`, [crewId]);
      if (Number(used!.n) > 0) throw new Error("a crew with people on it cannot be deleted; release the people first or keep the record");
      const r = await tx.client.query(`delete from crews where id = $1 and project_id = $2`, [crewId, projectId]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
      return c;
    });
    refresh(code, projectId);
    return ok("Crew deleted.");
  } catch (e) { return /cannot be deleted/.test(String(e)) ? fail("A crew that has had people on it is kept for the record. Release its members instead.") : message(e); }
}

export async function addMember(projectId: string, crewId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = memberSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      const c = await projectCode(tx, projectId);
      const crew = await tx.one<{ id: string }>(`select id from crews where id = $1 and project_id = $2`, [crewId, projectId]);
      if (!crew) throw new Error("row-level security: crew not visible");
      await tx.rows(`insert into crew_members (crew_id, employee_id, project_role, responsibility, period, override_reason) values ($1,$2,$3,$4,daterange($5::date,$6::date,'[]'),$7)`,
        [crewId, parsed.data.employee_id, parsed.data.project_role, emptyToNull(parsed.data.responsibility), parsed.data.from, parsed.data.to, emptyToNull(parsed.data.override_reason)]);
      return c;
    });
    refresh(code, projectId);
    return ok("Added. The person has been notified.");
  } catch (e) { return message(e, values); }
}

export async function releaseMember(projectId: string, memberId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      const c = await projectCode(tx, projectId);
      const r = await tx.client.query(`update crew_members set released_at = now() where id = $1 and project_id = $2 and released_at is null`, [memberId, projectId]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
      return c;
    });
    refresh(code, projectId);
    return ok("Released. Their dates are free again.");
  } catch (e) { return message(e); }
}

export async function createTask(projectId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = taskSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      const c = await projectCode(tx, projectId);
      await tx.rows(`insert into tasks (project_id, line_no, title, instructions, assignee_id, due_on, template_id) values ($1,$2,$3,$4,$5,$6,$7)`,
        [projectId, parsed.data.line_no === "" ? null : Number(parsed.data.line_no), parsed.data.title, emptyToNull(parsed.data.instructions), parsed.data.assignee_id, emptyToNull(parsed.data.due_on), emptyToNull(parsed.data.template_id)]);
      return c;
    });
    refresh(code, projectId);
    return ok("Task assigned. The person has been notified.");
  } catch (e) { return message(e, values); }
}

export async function cancelTask(taskId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`update tasks set status = 'cancelled' where id = $1`, [taskId]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
    });
    revalidatePath("/", "layout");
    return ok("Task cancelled.");
  } catch (e) { return message(e); }
}

/** The assignee's own step: accept, start, complete (with a note). The database checks who and in which order. */
export async function advanceTask(taskId: string, to: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  if (!["accepted", "in_progress", "completed"].includes(to)) return fail("Invalid step.");
  const note = String(fd.get("completion_note") ?? "").trim();
  if (to === "completed" && note.length < 3) return fail("Add a short completion note.", { completion_note: "Describe what was done" }, { completion_note: note });
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`update tasks set status = $2, completion_note = coalesce(nullif($3, ''), completion_note) where id = $1`, [taskId, to, note]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
    });
    revalidatePath("/", "layout");
    return ok(to === "completed" ? "Task completed." : to === "accepted" ? "Accepted." : "Started.");
  } catch (e) { return message(e, to === "completed" ? { completion_note: note } : undefined); }
}
