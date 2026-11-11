import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { withUser } from "@/lib/db";
import { fmtNumber } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { PageHeader, Panel, StatStrip, StatusTag } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Regional dashboard" };
export const dynamic = "force-dynamic";

type Dept = { department: string; people: string };

export default async function RegionDashboard({ params }: { params: Promise<{ regionCode: string }> }) {
  const { regionCode } = await params;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region) notFound();
  const canSeeStaff = ctx.can("employee.read", region.id);

  const data = await withUser(ctx.userId, async (tx) => {
    const cities = await tx.rows<{ id: string; name: string; is_active: boolean; people: string }>(
      `select b.id, b.name, b.is_active,
              (select count(*) from employees e where e.branch_id = b.id and e.status in ('active','on_leave','suspended'))::text as people
         from branches b where b.region_id = $1 order by b.name`, [region.id]);
    if (!canSeeStaff) return { cities, kpi: null, depts: [] as Dept[] };
    const kpi = await tx.one<{ active: string; on_leave: string; authorised: string; filled: string; present: string; expired: string; expiring: string }>(
      `select
         (select count(*) from employees where region_id = $1 and status = 'active')::text as active,
         (select count(*) from employees where region_id = $1 and status = 'on_leave')::text as on_leave,
         (select coalesce(sum(authorised_qty), 0) from region_positions where region_id = $1)::text as authorised,
         (select count(*) from employees where region_id = $1 and status in ('active','on_leave','suspended'))::text as filled,
         (select count(*) from attendance where region_id = $1 and work_date = app.today_riyadh() and check_in is not null)::text as present,
         (select count(*) from employee_certifications c join employees e on e.id = c.employee_id
            where e.region_id = $1 and e.status in ('active','on_leave') and c.expires_on < current_date)::text as expired,
         (select count(*) from employee_certifications c join employees e on e.id = c.employee_id
            where e.region_id = $1 and e.status in ('active','on_leave') and c.expires_on between current_date and current_date + 60)::text as expiring`, [region.id]);
    const depts = await tx.rows<Dept>(
      `select dep.name as department, count(*)::text as people from employees e join departments dep on dep.id = e.department_id
        where e.region_id = $1 and e.status in ('active','on_leave','suspended') group by dep.name, dep.sort_order order by dep.sort_order`, [region.id]);
    return { cities, kpi, depts };
  });
  const k = data.kpi;

  return (
    <>
      <PageHeader title={region.name} description={`Region ${region.code}. Project codes for this region use ${region.short_code}, for example NDT-003-${region.short_code}-26-0001.`} />
      {k && (
        <StatStrip stats={[
          { label: "Employees", value: fmtNumber(Number(k.active) + Number(k.on_leave)), hint: `${k.on_leave} on leave` },
          { label: "Vacant positions", value: fmtNumber(Number(k.authorised) - Number(k.filled)), tone: Number(k.authorised) - Number(k.filled) > 0 ? "watch" : "ok", hint: `of ${k.authorised} authorised` },
          { label: "Present today", value: fmtNumber(k.present) },
          { label: "Certificates expired", value: fmtNumber(k.expired), tone: Number(k.expired) > 0 ? "reject" : "ok" },
          { label: "Expiring in 60 days", value: fmtNumber(k.expiring), tone: Number(k.expiring) > 0 ? "restrict" : "ok" },
        ]} />
      )}
      <div className="grid gap-6 xl:grid-cols-2">
        {k && (
          <Panel title="Manpower by department" flush actions={<Link href={`/r/${region.code}/employees`} className="text-sm font-medium text-steel underline">All employees</Link>}>
            <DataTable rows={data.depts} rowKey={(d) => d.department} empty={{ title: "No employees yet" }}
              columns={[
                { key: "d", header: "Department", cell: (d) => d.department },
                { key: "p", header: "People", align: "right", cell: (d) => fmtNumber(d.people) },
              ]} />
          </Panel>
        )}
        <Panel title="Branch cities" flush>
          <DataTable rows={data.cities} rowKey={(b) => b.id} empty={{ title: "No cities configured", message: "Cities are created by the Super Admin." }}
            columns={[
              { key: "n", header: "City", cell: (b) => <span className="font-semibold">{b.name}</span> },
              { key: "p", header: "People", align: "right", cell: (b) => fmtNumber(b.people) },
              { key: "s", header: "Status", cell: (b) => <StatusTag tone={b.is_active ? "ok" : "neutral"}>{b.is_active ? "Active" : "Inactive"}</StatusTag> },
            ]} />
        </Panel>
      </div>
    </>
  );
}
