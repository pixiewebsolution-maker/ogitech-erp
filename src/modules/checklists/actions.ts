"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withUser } from "@/lib/db";
import { dbMessage, emptyToNull, fail, fieldErrors, formValues, ok, type ActionState } from "@/lib/actions";
import { requireContext } from "@/lib/session";
import { removeStored, saveFile, UploadError } from "@/lib/storage";
import { CHECKLIST_MESSAGES, answerSchema, itemSchema, reportSchema, templateSchema } from "./schema";

function message(e: unknown, values?: Record<string, string>): ActionState {
  const msg = e instanceof Error ? e.message : String(e);
  if (/checklist_templates_name_version_key/.test(msg)) return fail("A checklist with this name and version already exists.", { name: "Choose another name" }, values);
  if (/row-level security/i.test(msg)) return fail("You are not allowed to make this change.", undefined, values);
  if (CHECKLIST_MESSAGES.test(msg)) return fail(msg.charAt(0).toUpperCase() + msg.slice(1), undefined, values);
  return fail(dbMessage(e), undefined, values);
}
const everywhere = () => revalidatePath("/", "layout");
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

/* ------------------------------------------------------------------ templates */
export async function createTemplate(base: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = templateSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  let id: string;
  try {
    id = await withUser(ctx.userId, async (tx) => (await tx.one<{ id: string }>(`insert into checklist_templates (name, description) values ($1,$2) returning id`, [parsed.data.name, emptyToNull(parsed.data.description)]))!.id);
  } catch (e) { return message(e, values); }
  everywhere();
  redirect(`${base}/${id}`);
}

export async function addItem(templateId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = itemSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const v = parsed.data;
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      await tx.rows(
        `insert into checklist_items (template_id, sort_order, section, label, type, unit, min_value, max_value, options, required)
         values ($1, coalesce((select max(sort_order) + 1 from checklist_items where template_id = $1), 1), $2,$3,$4,$5,$6,$7,$8,$9)`,
        [templateId, v.section, v.label, v.type, v.type === "measurement" ? emptyToNull(v.unit) : null, v.type === "measurement" ? emptyToNull(v.min_value) : null,
          v.type === "measurement" ? emptyToNull(v.max_value) : null, v.type === "select" ? lines(v.options) : null, v.required === "on"]);
    });
    everywhere();
    return ok("Item added.");
  } catch (e) { return message(e, values); }
}

export async function deleteItem(itemId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`delete from checklist_items where id = $1`, [itemId]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
    });
    everywhere();
    return ok("Removed.");
  } catch (e) { return message(e); }
}

export async function setTemplateStatus(templateId: string, to: "approved" | "retired", _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`update checklist_templates set status = $2 where id = $1`, [templateId, to]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
    });
    everywhere();
    return ok(to === "approved" ? "Approved. It can now be given to tasks, and can no longer be edited." : "Retired. Tasks already using it keep working.");
  } catch (e) { return message(e); }
}

export async function newVersion(base: string, templateId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  let id: string;
  try {
    id = await withUser(ctx.userId, async (tx) => {
      const t = await tx.one<{ name: string; description: string | null; v: number }>(
        `select name, description, (select max(version) from checklist_templates x where x.name = t.name) + 1 as v from checklist_templates t where id = $1`, [templateId]);
      if (!t) throw new Error("row-level security: not found");
      const n = await tx.one<{ id: string }>(`insert into checklist_templates (name, description, version) values ($1,$2,$3) returning id`, [t.name, t.description, t.v]);
      await tx.rows(`insert into checklist_items (template_id, sort_order, section, label, type, unit, min_value, max_value, options, required)
                     select $2, sort_order, section, label, type, unit, min_value, max_value, options, required from checklist_items where template_id = $1`, [templateId, n!.id]);
      return n!.id;
    });
  } catch (e) { return message(e); }
  everywhere();
  redirect(`${base}/${id}`);
}

export async function deleteTemplate(base: string, templateId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`delete from checklist_templates where id = $1 and status = 'draft'`, [templateId]);
      if (!r.rowCount) throw new Error("row-level security: only drafts can be deleted");
    });
  } catch (e) { return message(e); }
  everywhere();
  redirect(base);
}

/* ------------------------------------------------------------------ answering and evidence */
export async function saveAnswer(instanceId: string, itemId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = answerSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  if (!parsed.data.value) return fail("Give an answer.", { value: "Required" }, values);
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      await tx.rows(
        `insert into checklist_responses (instance_id, item_id, value, remarks) values ($1,$2,$3,$4)
         on conflict (instance_id, item_id) do update set value = excluded.value, remarks = excluded.remarks`,
        [instanceId, itemId, parsed.data.value, emptyToNull(parsed.data.remarks)]);
    });
    everywhere();
    return ok("Saved.");
  } catch (e) { return message(e, values); }
}

export async function uploadEvidence(taskId: string, presetItem: string | null, _p: ActionState, fd: FormData): Promise<ActionState> {
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return fail("Choose at least one photo.", { files: "Choose a photo" });
  if (files.length > 10) return fail("Upload up to 10 photos at a time.", { files: "Too many photos" });
  const phase = String(fd.get("phase") ?? "during");
  const caption = emptyToNull(String(fd.get("caption") ?? "")?.slice(0, 200));
  const itemId = presetItem ?? emptyToNull(String(fd.get("item_id") ?? ""));
  if (!["before", "during", "after", "equipment", "other"].includes(phase)) return fail("Choose when the photo was taken.");
  const ctx = await requireContext();
  const stored: string[] = [];
  try {
    await withUser(ctx.userId, async (tx) => {
      const t = await tx.one<{ region_id: string; code: string }>(`select t.region_id, rg.code from tasks t join regions rg on rg.id = t.region_id where t.id = $1`, [taskId]);
      if (!t) throw new Error("row-level security: task not visible");
      for (const f of files) {
        const saved = await saveFile({ tx, userId: ctx.userId, regionId: t.region_id, regionCode: t.code, kind: "evidence", readPerm: "report.read",
          originalName: f.name, buffer: Buffer.from(await f.arrayBuffer()), allow: ["image"] });
        stored.push(saved.id);
        await tx.rows(`insert into evidence (task_id, item_id, file_id, phase, caption) values ($1,$2,$3,$4,$5)`, [taskId, itemId, saved.id, phase, caption]);
      }
    });
    everywhere();
    return ok(files.length === 1 ? "Photo added." : `${files.length} photos added.`);
  } catch (e) {
    return e instanceof UploadError ? fail(e.message, { files: e.message }) : message(e);
  }
}

export async function deleteEvidence(evidenceId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    const path = await withUser(ctx.userId, async (tx) => {
      const ev = await tx.one<{ file_id: string; storage_path: string }>(`select e.file_id, f.storage_path from evidence e join files f on f.id = e.file_id where e.id = $1`, [evidenceId]);
      if (!ev) throw new Error("row-level security: not found");
      const r = await tx.client.query(`delete from evidence where id = $1`, [evidenceId]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
      await tx.rows(`delete from files where id = $1`, [ev.file_id]);
      return ev.storage_path;
    });
    await removeStored(path);
    everywhere();
    return ok("Photo removed.");
  } catch (e) { return message(e); }
}

/* ------------------------------------------------------------------ reports */
export async function createReport(taskId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const title = String(fd.get("title") ?? "").trim() || "Service report";
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      await tx.rows(`insert into reports (task_id, title) values ($1,$2)`, [taskId, title.slice(0, 150)]);
    });
    everywhere();
    return ok("Report started. Write the summary and submit it for review.");
  } catch (e) { return message(e); }
}

export async function saveReport(reportId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const submit = values.intent === "submit";
  const parsed = reportSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`update reports set title = $2, summary = $3 where id = $1`, [reportId, parsed.data.title, emptyToNull(parsed.data.summary)]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
      if (submit) await tx.rows(`update reports set status = 'submitted' where id = $1`, [reportId]);
    });
    everywhere();
    return ok(submit ? "Submitted to QA/QC. You will be notified of the decision." : "Saved.");
  } catch (e) { return message(e, values); }
}

export async function reviewReport(reportId: string, decision: "approved" | "rejected", _p: ActionState, fd: FormData): Promise<ActionState> {
  const comment = String(fd.get("review_comment") ?? "").trim();
  if (decision === "rejected" && comment.length < 5) return fail("Say what must be corrected.", { review_comment: "Enter what must be corrected" }, { review_comment: comment });
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`update reports set status = $2, review_comment = $3 where id = $1`, [reportId, decision, emptyToNull(comment)]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
    });
    everywhere();
    return ok(decision === "approved" ? "Approved. The report is now frozen." : "Returned to the technician with your comment.");
  } catch (e) { return message(e, { review_comment: comment }); }
}

export async function releaseReport(reportId: string, release: boolean, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`update reports set released = $2 where id = $1`, [reportId, release]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
      if (release) {
        await tx.rows(`select app.notify_client(p.client_id, 'project.document', 'New report: ' || r.title, p.project_code || ' · ' || r.report_no, 'report', r.id::text)
                         from reports r join projects p on p.id = r.project_id where r.id = $1`, [reportId]);
      }
    });
    everywhere();
    return ok(release ? "Released. The client can now see this report." : "Withdrawn from the client.");
  } catch (e) { return message(e); }
}
