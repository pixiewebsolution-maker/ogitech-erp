import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { fmtDate, fmtDateTime, todayRiyadh } from "@/lib/format";
import { advanceTask } from "@/modules/crews/actions";
import { AdvanceForm } from "@/modules/crews/components/crew-forms";
import { TASK_NEXT, TASK_STATUS } from "@/modules/crews/schema";
import { createReport, deleteEvidence, saveAnswer, saveReport, uploadEvidence } from "@/modules/checklists/actions";
import { AnswerForm, EvidenceForm, ReportEditForm } from "@/modules/checklists/components/forms";
import { taskRun, type EvidenceRow } from "@/modules/checklists/queries";
import { PHASE_LABEL, REPORT_STATUS, RESULT_LABEL, RESULT_TONE } from "@/modules/checklists/schema";
import { ConfirmButton } from "@/components/ui/form";
import { Alert, buttonClass, Panel, StatusTag } from "@/components/ui/primitives";
import { PlainAction } from "@/modules/commercial/components/quote-forms";

export const metadata: Metadata = { title: "Task" };
export const dynamic = "force-dynamic";

function Photos({ rows, canRemove }: { rows: EvidenceRow[]; canRemove: boolean }) {
  if (!rows.length) return null;
  return (
    <ul className="mt-3 grid grid-cols-2 gap-3">
      {rows.map((e) => (
        <li key={e.id} className="overflow-hidden rounded-control border border-line bg-surface">
          <a href={`/api/files/${e.file_id}`} target="_blank" rel="noreferrer" className="block aspect-[4/3] bg-sunken">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/files/${e.file_id}`} alt={e.caption ?? `${PHASE_LABEL[e.phase]} photo`} loading="lazy" className="size-full object-cover" />
          </a>
          <div className="space-y-1 p-2 text-[13px]">
            <p className="text-ink-2">{e.caption ?? PHASE_LABEL[e.phase]}</p>
            <p className="text-ink-3">{PHASE_LABEL[e.phase]} · {fmtDateTime(e.captured_at)}</p>
            {canRemove && <ConfirmButton variant="secondary" label="Remove" title="Remove this photo?" message="The photo is deleted." confirmLabel="Remove" action={deleteEvidence.bind(null, e.id)} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireContext();
  const run = await taskRun(ctx.userId, id);
  if (!run) notFound();
  const { task, instance, responses, evidence, report } = run;
  const mine = task.assignee_user === ctx.userId;
  const open = ["accepted", "in_progress"].includes(task.status);
  const edit = mine && open;
  const byItem = new Map(responses.map((r) => [r.item_id, r]));
  const items = instance?.snapshot ?? [];
  const sections = [...new Set(items.map((i) => i.section))];
  const required = items.filter((i) => i.required && i.type !== "photo");
  const answered = required.filter((i) => byItem.has(i.id)).length;
  const next = TASK_NEXT[task.status];
  const late = task.due_on && task.due_on < todayRiyadh() && !["completed", "cancelled"].includes(task.status);
  const general = evidence.filter((e) => !e.item_id);
  const photoItems = items.filter((i) => i.type === "photo").map((i) => ({ value: i.id, label: i.label }));
  const canReport = task.status === "completed" && (mine ? ctx.can("report.submit", task.region_id) : ctx.can("crew.manage", task.region_id));

  return (
    <>
      <p className="mb-2 text-sm"><Link href={mine ? "/me/tasks" : `/r/${task.region_code}/projects/${task.project_id}`} className="font-medium text-steel underline">{mine ? "My tasks" : "Back to the project"}</Link></p>
      <div className="flex items-start justify-between gap-3"><p className="code text-[13px] text-steel">{task.project_code}</p><StatusTag tone={TASK_STATUS[task.status].tone}>{TASK_STATUS[task.status].label}</StatusTag></div>
      <h1 className="mt-1 text-[26px] font-semibold leading-tight text-ink">{task.title}</h1>
      <p className="text-sm text-ink-2">{task.project_title}{task.site_location ? ` · ${task.site_location}` : ""}</p>
      <p className="mt-1 text-sm text-ink-2">Assigned to {task.assignee}{task.due_on ? <> · <span className={late ? "font-semibold text-reject" : ""}>{late ? "overdue, was due " : "due "}{fmtDate(task.due_on)}</span></> : ""}</p>
      {task.instructions && <p className="mt-3 whitespace-pre-line rounded-control bg-sunken px-3 py-2 text-sm text-ink">{task.instructions}</p>}
      {!mine && <div className="mt-4"><Alert tone="info">You are viewing {task.assignee}’s task. Only they can fill in the checklist and add photos.</Alert></div>}

      <div className="mt-6 space-y-6">
        {mine && next && next.to !== "completed" && <Panel><AdvanceForm action={advanceTask.bind(null, task.id, next.to)} label={next.label} /></Panel>}

        {instance && (
          <section aria-label="Checklist" className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-semibold">{instance.template_name} <span className="text-sm font-normal text-ink-3">v{instance.template_version}</span></h2>
              <p className="text-sm text-ink-2">{answered} of {required.length} required answered</p>
            </div>
            {mine && task.status === "assigned" && <Alert tone="watch">Accept the task to start the checklist.</Alert>}
            {sections.map((s) => (
              <Panel key={s} title={s}>
                <ul className="divide-y divide-line">
                  {items.filter((i) => i.section === s).map((i) => {
                    const r = byItem.get(i.id); const pics = evidence.filter((e) => e.item_id === i.id);
                    return (
                      <li key={i.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-3">
                          <p className="font-semibold leading-snug text-ink">{i.label}{i.required && <span aria-label="required" className="text-reject"> *</span>}</p>
                          {i.type === "photo" ? <StatusTag tone={pics.length ? "ok" : i.required ? "watch" : "neutral"}>{pics.length ? `${pics.length} ${pics.length === 1 ? "photo" : "photos"}` : "No photo"}</StatusTag>
                            : r?.result ? <StatusTag tone={RESULT_TONE[r.result]}>{RESULT_LABEL[r.result]}</StatusTag> : r ? <StatusTag tone="info">Answered</StatusTag> : <StatusTag tone="neutral">Not answered</StatusTag>}
                        </div>
                        {i.type !== "photo" && r && !edit && <p className="text-sm text-ink-2">Answer: <strong className="text-ink">{r.value}{i.unit ? ` ${i.unit}` : ""}</strong>{r.remarks ? ` · ${r.remarks}` : ""}</p>}
                        {i.type === "photo" ? (
                          <>
                            <Photos rows={pics} canRemove={edit} />
                            {edit && <EvidenceForm action={uploadEvidence.bind(null, task.id, i.id)} preset />}
                          </>
                        ) : edit ? <AnswerForm action={saveAnswer.bind(null, instance.id, i.id)} item={i} current={r?.value ?? null} remarks={r?.remarks ?? null} /> : null}
                      </li>
                    );
                  })}
                </ul>
              </Panel>
            ))}
          </section>
        )}

        <Panel title="Photos and evidence" description="Photos taken for this task. They are attached to the report.">
          {general.length === 0 && !edit && <p className="text-sm text-ink-2">No general photos.</p>}
          <Photos rows={general} canRemove={edit} />
          {edit && <div className="mt-4"><EvidenceForm action={uploadEvidence.bind(null, task.id, null)} items={photoItems} /></div>}
        </Panel>

        {mine && task.status === "in_progress" && next?.to === "completed" && (
          <Panel title="Finish the task" description={instance ? `${answered} of ${required.length} required answers given. Required photos must be uploaded too.` : undefined}>
            <AdvanceForm action={advanceTask.bind(null, task.id, "completed")} label="Mark completed" withNote />
          </Panel>
        )}
        {task.status === "completed" && task.completion_note && <Panel title="Completion note"><p className="text-sm text-ink">{task.completion_note}</p></Panel>}

        {task.status === "completed" && (
          <Panel title="Report" description="The report packages the checklist, photos and your summary for QA/QC review.">
            {!report && canReport && (
              <PlainAction action={createReport.bind(null, task.id)} label="Start the report" pending="Starting…" hint="Creates a draft you can write the summary in." />
            )}
            {!report && !canReport && <p className="text-sm text-ink-2">No report has been started for this task.</p>}
            {report && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3"><span className="code">{report.report_no}</span><StatusTag tone={REPORT_STATUS[report.status].tone}>{REPORT_STATUS[report.status].label}</StatusTag><span className="text-sm text-ink-3">version {report.version}</span></div>
                {report.status === "rejected" && report.review_comment && <Alert tone="reject" title="QA/QC returned this report">{report.review_comment}</Alert>}
                {mine && ["draft", "rejected"].includes(report.status) && (
                  <ReportEditForm action={saveReport.bind(null, report.id)} title={report.title} summary={report.summary} resubmit={report.status === "rejected"} />
                )}
                <Link href={`/reports/${report.id}`} className={buttonClass("secondary")}>Open the report</Link>
              </div>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}
