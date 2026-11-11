import type { Metadata } from "next";
import { requireRole } from "@/lib/session";
import { withUser } from "@/lib/db";
import { PageHeader, Panel, StatStrip } from "@/components/ui/primitives";
import { EmployeesView, type Filters } from "@/modules/employees/components/employees-view";
import { QuotaMatrix } from "@/modules/admin/components/admin-forms";
import { saveQuotas } from "@/modules/admin/actions";

export const metadata: Metadata = { title: "Employees" };
export const dynamic = "force-dynamic";

export default async function AdminEmployees({ searchParams }: { searchParams: Promise<Filters> }) {
  const filters = await searchParams;
  const ctx = await requireRole(["super_admin"]);

  const data = await withUser(ctx.userId, async (tx) => {
    const regions = await tx.rows<{ id: string; code: string; name: string }>(`select id, code, name from regions order by sort_order`);
    const designations = await tx.rows<{ id: string; name: string }>(`select id, name from designations order by sort_order`);
    const cells = await tx.rows<{ region_id: string; designation_id: string; authorised: number; filled: number }>(
      `select rp.region_id, rp.designation_id, rp.authorised_qty as authorised,
              (select count(*)::int from employees e where e.region_id = rp.region_id and e.designation_id = rp.designation_id
                  and e.status in ('active','on_leave','suspended')) as filled
         from region_positions rp`);
    return { regions, designations, cells };
  });
  const map: Record<string, { authorised: number; filled: number }> = {};
  for (const c of data.cells) map[`${c.region_id}_${c.designation_id}`] = { authorised: c.authorised, filled: c.filled };
  const authorised = data.cells.reduce((n, c) => n + c.authorised, 0);
  const filled = data.cells.reduce((n, c) => n + c.filled, 0);

  return (
    <>
      <PageHeader title="Employees, all regions" description="Consolidated workforce across the five regions, and the authorised headcount for each region." />
      <StatStrip stats={[
        { label: "Authorised positions", value: authorised },
        { label: "Filled", value: filled, tone: "ok" },
        { label: "Vacant", value: authorised - filled, tone: authorised - filled > 0 ? "watch" : "ok" },
      ]} />
      <Panel title="Authorised headcount" description="Hiring is blocked once a designation reaches its authorised number in a region. Quotas cannot be set below the people already in post." className="mb-6">
        <QuotaMatrix action={saveQuotas} regions={data.regions} designations={data.designations} cells={map} canEdit={ctx.can("region.manage", null)} />
      </Panel>
      <h2 className="mb-3 text-xl font-semibold">All employees</h2>
      <EmployeesView userId={ctx.userId} basePath="/admin/employees" filters={filters} regions={data.regions} designations={data.designations} />
    </>
  );
}
