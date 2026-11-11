import type { Metadata } from "next";
import { requireContext } from "@/lib/session";
import { withUser } from "@/lib/db";
import Link from "next/link";
import { fmtDate, fmtTime } from "@/lib/format";
import { myWork } from "@/modules/crews/queries";
import { EmptyState, Panel, StatusTag } from "@/components/ui/primitives";
import { checkIn, checkOut } from "@/modules/attendance/actions";
import { SelfAttendanceButton } from "@/modules/attendance/components/forms";

export const metadata: Metadata = { title: "Today" };
export const dynamic = "force-dynamic";

export default async function EmployeeHome() {
  const ctx = await requireContext();
  const first = ctx.name.split(/\s+/)[0];

  const emp = await withUser(ctx.userId, (tx) => tx.one<{
    id: string; employee_no: string; designation: string; branch: string; region_name: string; check_in: Date | null; check_out: Date | null;
  }>(
    `select e.id, e.employee_no, d.name as designation, b.name as branch, r.name as region_name, a.check_in, a.check_out
       from employees e join designations d on d.id = e.designation_id join branches b on b.id = e.branch_id join regions r on r.id = e.region_id
       left join attendance a on a.employee_id = e.id and a.work_date = app.today_riyadh()
      where e.user_id = $1`, [ctx.userId]));

  const work = await myWork(ctx.userId);
  const openTasks = work.tasks.filter((t) => !["completed", "cancelled"].includes(t.status));

  return (
    <>
      <h1 className="text-[30px] font-semibold leading-tight text-ink">Hello, {first}</h1>
      <p className="mt-1 text-sm text-ink-2">
        {emp ? <>{emp.designation} · {emp.branch}, {emp.region_name} · <span className="code">{emp.employee_no}</span></> : ctx.roles.map((r) => r.name).join(" · ")}
      </p>

      {emp && (
        <Panel title="Attendance today" className="mt-6"
          actions={emp.check_out ? <StatusTag tone="ok">Day complete</StatusTag> : emp.check_in ? <StatusTag tone="ok">Present</StatusTag> : <StatusTag tone="neutral">Not checked in</StatusTag>}>
          <p className="mb-4 text-sm text-ink-2">
            {emp.check_in ? <>Checked in at <strong className="text-ink">{fmtTime(emp.check_in)}</strong>{emp.check_out && <> · out at <strong className="text-ink">{fmtTime(emp.check_out)}</strong></>}</> : "You have not checked in yet."}
          </p>
          {!emp.check_in && <SelfAttendanceButton action={checkIn} label="Check in" />}
          {emp.check_in && !emp.check_out && <SelfAttendanceButton action={checkOut} label="Check out" />}
        </Panel>
      )}

      <Panel title="Assigned work" className="mt-6" actions={openTasks.length ? <Link href="/me/tasks" className="text-sm font-semibold text-steel underline">{openTasks.length} open {openTasks.length === 1 ? "task" : "tasks"}</Link> : undefined}>
        {work.assignments.length === 0 ? (
          <EmptyState title="Nothing assigned yet">
            When your manager puts you on a crew, the project code, place, crew and dates appear here, and you are notified.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {work.assignments.map((a) => (
              <li key={a.id} className="space-y-0.5 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <p className="code text-[13px] text-steel">{a.project_code}</p>
                  <p className="whitespace-nowrap text-[13px] text-ink-2">{fmtDate(a.from)} to {fmtDate(a.to)}</p>
                </div>
                <p className="font-semibold text-ink">{a.title}</p>
                <p className="text-sm text-ink-2">{a.project_role} · {a.crew}{a.site_location ? ` · ${a.site_location}` : ""}</p>
                {a.leader && a.project_role !== "Team leader" && <p className="text-sm text-ink-3">Team leader: {a.leader}</p>}
                {a.responsibility && <p className="text-sm text-ink-2">{a.responsibility}</p>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
