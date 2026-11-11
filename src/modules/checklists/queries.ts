import "server-only";
import { withUser } from "@/lib/db";
import type { SnapshotItem } from "./schema";

export type TemplateRow = { id: string; name: string; description: string | null; version: number; status: string; is_sample: boolean; items: number; used: number; approved_at: Date | null };

export async function listTemplates(userId: string) {
  return withUser(userId, (tx) => tx.rows<TemplateRow>(
    `select t.id, t.name, t.description, t.version, t.status, t.is_sample, t.approved_at,
            (select count(*)::int from checklist_items i where i.template_id = t.id) as items,
            (select count(*)::int from checklist_instances n where n.template_id = t.id) as used
       from checklist_templates t order by (t.status = 'retired'), t.name, t.version desc`));
}

export type TemplateItem = { id: string; sort_order: number; section: string; label: string; type: string; unit: string | null; min_value: string | null; max_value: string | null; options: string[] | null; required: boolean };

export async function getTemplate(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withUser(userId, async (tx) => {
    const t = await tx.one<TemplateRow>(
      `select t.id, t.name, t.description, t.version, t.status, t.is_sample, t.approved_at, 0 as items,
              (select count(*)::int from checklist_instances n where n.template_id = t.id) as used from checklist_templates t where t.id = $1`, [id]);
    if (!t) return null;
    const items = await tx.rows<TemplateItem>(
      `select id, sort_order, section, label, type, unit, min_value::text, max_value::text, options, required from checklist_items where template_id = $1 order by sort_order, label`, [id]);
    return { t, items };
  });
}

export async function approvedTemplates(userId: string) {
  return withUser(userId, (tx) => tx.rows<{ id: string; label: string }>(
    `select id, name || ' (v' || version || ')' as label from checklist_templates where status = 'approved' order by name, version desc`));
}

export type EvidenceRow = { id: string; file_id: string; item_id: string | null; phase: string; caption: string | null; captured_at: Date };
export type ResponseRow = { item_id: string; value: string | null; result: string | null; remarks: string | null };

export type TaskRun = {
  task: { id: string; title: string; instructions: string | null; status: string; due_on: string | null; completion_note: string | null; project_id: string; project_code: string; project_title: string;
          site_location: string | null; region_id: string; region_code: string; assignee_id: string; assignee: string; assignee_user: string | null };
  instance: { id: string; template_name: string; template_version: number; snapshot: SnapshotItem[] } | null;
  responses: ResponseRow[];
  evidence: EvidenceRow[];
  report: { id: string; report_no: string; status: string; title: string; summary: string | null; review_comment: string | null; version: number; released: boolean } | null;
};

export async function taskRun(userId: string, taskId: string): Promise<TaskRun | null> {
  if (!/^[0-9a-f-]{36}$/i.test(taskId)) return null;
  return withUser(userId, async (tx) => {
    const task = await tx.one<TaskRun["task"]>(
      `select t.id, t.title, t.instructions, t.status, t.due_on::text, t.completion_note, t.project_id, p.project_code, p.title as project_title, p.site_location,
              t.region_id, coalesce(rg.code, '') as region_code, t.assignee_id, app.task_assignee_name(t.id) as assignee, app.task_assignee_user(t.id) as assignee_user
         from tasks t join projects p on p.id = t.project_id left join regions rg on rg.id = t.region_id where t.id = $1`, [taskId]);
    if (!task) return null;
    const instance = await tx.one<NonNullable<TaskRun["instance"]>>(`select id, template_name, template_version, snapshot from checklist_instances where task_id = $1`, [taskId]);
    const responses = instance ? await tx.rows<ResponseRow>(`select item_id, value, result, remarks from checklist_responses where instance_id = $1`, [instance.id]) : [];
    const evidence = await tx.rows<EvidenceRow>(`select id, file_id, item_id, phase, caption, captured_at from evidence where task_id = $1 order by captured_at`, [taskId]);
    const report = await tx.one<NonNullable<TaskRun["report"]>>(`select id, report_no, status, title, summary, review_comment, version, released from reports where task_id = $1`, [taskId]);
    return { task, instance: instance ?? null, responses, evidence, report: report ?? null };
  });
}

export type ReportListRow = { id: string; report_no: string; title: string; status: string; version: number; released: boolean; project_code: string; project_id: string; assignee: string; submitted_at: Date | null; failed: number | null; region_code: string };

export async function listReports(userId: string, f: { regionId?: string; status?: string; clientId?: string }) {
  return withUser(userId, (tx) => tx.rows<ReportListRow>(
    `select r.id, r.report_no, r.title, r.status, r.version, r.released, p.project_code, p.id as project_id, app.task_assignee_name(r.task_id) as assignee, r.submitted_at, coalesce(rg.code, '') as region_code,
            (r.data #>> '{checklist,failed}')::int as failed
       from reports r join projects p on p.id = r.project_id left join regions rg on rg.id = r.region_id
      where ($1::uuid is null or r.region_id = $1) and ($2::text is null or r.status = $2) and ($3::uuid is null or (p.client_id = $3 and r.released and r.status = 'approved'))
      order by (r.status = 'submitted') desc, coalesce(r.submitted_at, r.created_at) desc limit 100`, [f.regionId ?? null, f.status ?? null, f.clientId ?? null]));
}

export type ReportData = {
  project: { code: string; title: string; site: string | null; client: string; region: string };
  task: { title: string; instructions: string | null; assignee: string; due_on: string | null; started_at: string | null; completed_at: string | null; note: string | null; service: string | null };
  checklist?: { name: string; version: number; passed: number; failed: number; items: { section: string; label: string; type: string; unit: string | null; min: number | null; max: number | null; value: string | null; result: string | null; remarks: string | null }[] };
  evidence: { file_id: string; caption: string | null; phase: string; at: string; item: string | null }[];
};

export async function getReport(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withUser(userId, (tx) => tx.one<{
    id: string; report_no: string; task_id: string; project_id: string; region_id: string; region_code: string; version: number; status: string; title: string; summary: string | null; data: ReportData | null;
    submitted_at: Date | null; submitter: string | null; reviewed_at: Date | null; reviewer: string | null; review_comment: string | null; released: boolean; released_at: Date | null; assignee_user: string | null; project_code: string;
  }>(
    `select r.id, r.report_no, r.task_id, r.project_id, r.region_id, coalesce(rg.code, '') as region_code, r.version, r.status, r.title, r.summary, r.data, r.submitted_at, app.person_name(r.submitted_by) as submitter,
            r.reviewed_at, app.person_name(r.reviewed_by) as reviewer, r.review_comment, r.released, r.released_at, app.task_assignee_user(r.task_id) as assignee_user, p.project_code
       from reports r left join regions rg on rg.id = r.region_id join projects p on p.id = r.project_id
      where r.id = $1`, [id]));
}

/** Per-task checklist progress and photo counts for a project's task table. */
export async function taskProgress(userId: string, projectId: string) {
  return withUser(userId, (tx) => tx.rows<{ task_id: string; required: number; answered: number; photos: number; report_id: string | null; report_no: string | null; report_status: string | null }>(
    `select t.id as task_id,
            coalesce((select count(*)::int from jsonb_array_elements(i.snapshot) e where (e->>'required')::boolean and e->>'type' <> 'photo'), 0) as required,
            coalesce((select count(*)::int from jsonb_array_elements(i.snapshot) e where (e->>'required')::boolean and e->>'type' <> 'photo'
                        and exists (select 1 from checklist_responses r where r.instance_id = i.id and r.item_id = (e->>'id')::uuid)), 0) as answered,
            (select count(*)::int from evidence v where v.task_id = t.id) as photos,
            r.id as report_id, r.report_no, r.status as report_status
       from tasks t left join checklist_instances i on i.task_id = t.id left join reports r on r.task_id = t.id where t.project_id = $1`, [projectId]));
}
