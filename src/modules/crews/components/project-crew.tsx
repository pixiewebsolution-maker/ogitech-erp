import Link from "next/link";
import { approvedTemplates, taskProgress } from "@/modules/checklists/queries";
import { REPORT_STATUS } from "@/modules/checklists/schema";
import { ConfirmButton } from "@/components/ui/form";
import { DataTable } from "@/components/ui/data-table";
import { Alert, Panel, StatusTag } from "@/components/ui/primitives";
import { fmtDate, todayRiyadh } from "@/lib/format";
import { addMember, cancelTask, createCrew, createTask, deleteCrew, releaseMember } from "../actions";
import { candidates, projectCrews, projectTasks } from "../queries";
import { TASK_STATUS } from "../schema";
import { CrewForm, MemberForm, TaskForm } from "./crew-forms";

const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);

/** Crew builder and task list for one project. Crews and assignments freeze once the project is completed or cancelled. */
export async function ProjectCrew({ userId, project, regionId, services, canManage, canOverride }: {
  userId: string; regionId: string; canManage: boolean; canOverride: boolean;
  project: { id: string; status: string; start_date: string | null; end_date: string | null };
  services: { line_no: number; service_code: string; service_name: string }[];
}) {
  const open = ["planning", "in_progress"].includes(project.status);
  const today = todayRiyadh();
  const from = project.start_date && project.start_date > today ? project.start_date : today;
  const to = project.end_date && project.end_date >= from ? project.end_date : addDays(from, 13);
  const [crews, tasks, cands, templates, progress] = await Promise.all([
    projectCrews(userId, project.id), projectTasks(userId, project.id), canManage && open ? candidates(userId, regionId, from, to) : Promise.resolve([]),
    canManage && open ? approvedTemplates(userId) : Promise.resolve([]), taskProgress(userId, project.id),
  ]);
  const prog = new Map(progress.map((x) => [x.task_id, x]));
  const options = cands.map((c) => ({
    id: c.id, busy: !!c.busy_code,
    label: `${c.name} · ${c.designation}${c.busy_code ? ` · BUSY on ${c.busy_code} until ${fmtDate(c.busy_to)}` : " · free"}${c.cert_issue ? ` · ${c.cert_issue}` : ""}`,
  }));
  const active = crews.flatMap((c) => c.members.filter((m) => !m.released));
  const assignees = [...new Map(active.map((m) => [m.employee_id, { id: m.employee_id, label: `${m.name} · ${m.project_role}` }])).values()];
  const lines = services.map((s) => ({ value: String(s.line_no), label: `${s.line_no}. ${s.service_code} ${s.service_name}` }));

  return (
    <>
      <Panel title="Crews" description="Who is on this project, in which role and for which dates. Nobody can be on two crews on the same dates without a manager’s recorded reason.">
        {!open && <div className="mb-4"><Alert tone="info">This project is {project.status.replace("_", " ")}; crews are kept as a record and can no longer change.</Alert></div>}
        {crews.length === 0 && <p className="text-sm text-ink-2">No crew yet.{canManage && open ? " Create one below, then add people." : ""}</p>}
        <div className="space-y-6">
          {crews.map((c) => (
            <section key={c.id} aria-label={c.name} className="rounded-panel border border-line">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-sunken px-4 py-2.5">
                <div><h3 className="text-base font-semibold">{c.name}</h3>{c.notes && <p className="text-[13px] text-ink-3">{c.notes}</p>}</div>
                {canManage && c.members.length === 0 && (
                  <ConfirmButton variant="secondary" label="Delete crew" title="Delete this crew?" message="It has no people on it." confirmLabel="Delete" action={deleteCrew.bind(null, project.id, c.id)} />)}
              </header>
              <DataTable rows={c.members} rowKey={(m) => m.id} empty={{ title: "No one on this crew yet" }}
                columns={[
                  { key: "n", header: "Person", cell: (m) => <><span className={m.released ? "text-ink-3 line-through" : "font-medium"}>{m.name}</span><span className="block text-[13px] text-ink-3">{m.designation}</span></> },
                  { key: "r", header: "Role", cell: (m) => <>{m.project_role}{m.responsibility && <span className="block text-[13px] text-ink-3">{m.responsibility}</span>}</> },
                  { key: "d", header: "Dates", className: "whitespace-nowrap text-ink-2", cell: (m) => `${fmtDate(m.from)} to ${fmtDate(m.to)}` },
                  { key: "s", header: "", cell: (m) => (m.released ? <StatusTag tone="neutral">Released</StatusTag> : m.overridden ? <span title={m.override_reason ?? ""}><StatusTag tone="restrict">Double-assigned</StatusTag></span> : null) },
                  ...(canManage && open ? [{ key: "a", header: "", align: "right" as const, cell: (m: typeof c.members[number]) => (m.released ? null :
                    <ConfirmButton variant="secondary" label="Release" title={`Release ${m.name}?`} message="Their dates become free for other projects straight away." confirmLabel="Release" action={releaseMember.bind(null, project.id, m.id)} />) }] : []),
                ]} />
              {canManage && open && (
                <details className="border-t border-line p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-steel">Add a person to {c.name}</summary>
                  <div className="mt-4"><MemberForm action={addMember.bind(null, project.id, c.id)} candidates={options} from={from} to={to} canOverride={canOverride} /></div>
                </details>
              )}
            </section>
          ))}
        </div>
        {canManage && open && <div className="mt-6 border-t border-line pt-5"><h3 className="mb-3 text-base font-semibold">New crew</h3><CrewForm action={createCrew.bind(null, project.id)} /></div>}
      </Panel>

      <Panel title="Tasks" description="Work given to crew members. The person accepts it, starts it and completes it from their phone." flush>
        <DataTable rows={tasks} rowKey={(t) => t.id} empty={{ title: "No tasks yet" }}
          columns={[
            { key: "t", header: "Task", cell: (t) => <><span className="font-medium">{t.title}</span>{t.service_code && <span className="code block text-[13px] text-ink-3">{t.service_code}</span>}{t.completion_note && <span className="block text-[13px] text-ink-2">{t.completion_note}</span>}</> },
            { key: "a", header: "Assigned to", className: "text-ink-2", cell: (t) => t.assignee },
            { key: "d", header: "Due", className: "whitespace-nowrap text-ink-2", cell: (t) => (t.due_on ? fmtDate(t.due_on) : "—") },
            { key: "s", header: "Status", cell: (t) => <StatusTag tone={TASK_STATUS[t.status].tone}>{TASK_STATUS[t.status].label}</StatusTag> },
            { key: "w", header: "Work record", cell: (t) => {
              const g = prog.get(t.id);
              return (
                <span className="flex flex-col items-start gap-1 text-[13px] text-ink-2">
                  <Link href={`/me/tasks/${t.id}`} className="font-semibold text-steel underline">Open</Link>
                  {t.has_checklist && g && <span>Checklist {g.answered}/{g.required}</span>}
                  {g && g.photos > 0 && <span>{g.photos} {g.photos === 1 ? "photo" : "photos"}</span>}
                  {g?.report_id && <Link href={`/reports/${g.report_id}`} className="text-steel underline">{g.report_no} · {REPORT_STATUS[g.report_status!].label}</Link>}
                </span>);
            } },
            ...(canManage ? [{ key: "x", header: "", align: "right" as const, cell: (t: typeof tasks[number]) => (["completed", "cancelled"].includes(t.status) ? null :
              <ConfirmButton variant="secondary" label="Cancel" title="Cancel this task?" message="The person is no longer expected to do it." confirmLabel="Cancel task" action={cancelTask.bind(null, t.id)} />) }] : []),
          ]} />
        {canManage && open && <div className="border-t border-line p-5"><TaskForm action={createTask.bind(null, project.id)} assignees={assignees} lines={lines} templates={templates.map((t) => ({ value: t.id, label: t.label }))} /></div>}
      </Panel>
    </>
  );
}
