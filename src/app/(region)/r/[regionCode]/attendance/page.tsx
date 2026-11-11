import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { withUser } from "@/lib/db";
import { fmtDate, fmtTime, todayRiyadh } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { Button, buttonClass, Input, PageHeader, Panel, StatStrip, StatusTag } from "@/components/ui/primitives";
import { recordAttendance } from "@/modules/attendance/actions";
import { RecordAttendanceForm } from "@/modules/attendance/components/forms";

export const metadata: Metadata = { title: "Attendance" };
export const dynamic = "force-dynamic";

type Row = { id: string; employee_no: string; full_name: string; designation: string; status: string; check_in: Date | null; check_out: Date | null; source: string | null };

export default async function AttendancePage({ params, searchParams }: { params: Promise<{ regionCode: string }>; searchParams: Promise<{ date?: string }> }) {
  const { regionCode } = await params;
  const sp = await searchParams;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !(ctx.can("attendance.read", region.id) || ctx.can("attendance.manage", region.id))) notFound();
  const canManage = ctx.can("attendance.manage", region.id);
  const today = todayRiyadh();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today;

  const rows = await withUser(ctx.userId, (tx) => tx.rows<Row>(
    `select e.id, e.employee_no, e.full_name, d.name as designation, e.status, a.check_in, a.check_out, a.source
       from employees e join designations d on d.id = e.designation_id
       left join attendance a on a.employee_id = e.id and a.work_date = $2::date
      where e.region_id = $1 and e.status in ('active','on_leave')
      order by d.sort_order, e.full_name`, [region.id, date]));

  const present = rows.filter((r) => r.check_in).length;
  const onLeave = rows.filter((r) => r.status === "on_leave").length;
  const expected = rows.length - onLeave;

  return (
    <>
      <PageHeader title="Attendance" description={`${region.name} · ${fmtDate(date)}. Times are Riyadh time. Employees check in themselves from the mobile portal; administrators can correct entries.`} />
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3 rounded-panel border border-line bg-surface p-4 shadow-panel">
        <label className="w-48"><span className="label">Date</span><Input type="date" name="date" defaultValue={date} max={today} className="mt-1" /></label>
        <Button type="submit" variant="primary">Show</Button>
        {date !== today && <Link href={`/r/${region.code}/attendance`} className={buttonClass("ghost")}>Today</Link>}
      </form>
      <StatStrip stats={[
        { label: "Present", value: present, tone: "ok" },
        { label: "Not checked in", value: Math.max(0, expected - rows.filter((r) => r.check_in && r.status !== "on_leave").length), tone: expected - present > 0 ? "watch" : "ok" },
        { label: "On leave", value: onLeave },
        { label: "On the roster", value: rows.length },
      ]} />
      <Panel flush>
        <DataTable
          rows={rows}
          rowKey={(r) => r.id}
          empty={{ title: "No active employees in this region" }}
          columns={[
            { key: "no", header: "No.", cell: (r) => <span className="code text-ink-2">{r.employee_no}</span> },
            { key: "n", header: "Employee", cell: (r) => <Link href={`/r/${region.code}/employees/${r.id}`} className="font-semibold text-steel underline">{r.full_name}</Link> },
            { key: "d", header: "Designation", className: "text-ink-2", cell: (r) => r.designation },
            { key: "i", header: "In", cell: (r) => fmtTime(r.check_in) },
            { key: "o", header: "Out", cell: (r) => fmtTime(r.check_out) },
            { key: "s", header: "Status", cell: (r) =>
              r.status === "on_leave" ? <StatusTag tone="watch">On leave</StatusTag>
              : r.check_in ? <StatusTag tone="ok">{r.check_out ? "Day complete" : "Present"}</StatusTag>
              : <StatusTag tone="neutral">Not checked in</StatusTag> },
            ...(canManage ? [{ key: "a", header: "Correct", cell: (r: Row) => (
              <RecordAttendanceForm action={recordAttendance.bind(null, r.id, date)}
                checkIn={r.check_in ? fmtTime(r.check_in) : undefined} checkOut={r.check_out ? fmtTime(r.check_out) : undefined} />) }] : []),
          ]}
        />
      </Panel>
    </>
  );
}
