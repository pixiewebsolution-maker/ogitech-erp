import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { withUser } from "@/lib/db";
import { DataTable } from "@/components/ui/data-table";
import { LinkButton, PageHeader, Panel, StatusTag } from "@/components/ui/primitives";
import { employeeFormOptions, headcount } from "@/modules/employees/queries";
import { EmployeesView, type Filters } from "@/modules/employees/components/employees-view";

export const metadata: Metadata = { title: "Employees" };
export const dynamic = "force-dynamic";

export default async function EmployeesPage({ params, searchParams }: { params: Promise<{ regionCode: string }>; searchParams: Promise<Filters> }) {
  const { regionCode } = await params;
  const filters = await searchParams;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !ctx.can("employee.read", region.id)) notFound();

  const [hc, opts] = await Promise.all([headcount(ctx.userId, region.id), employeeFormOptions(ctx.userId, region.id)]);
  const filled = hc.reduce((n, r) => n + r.filled, 0);
  const authorised = hc.reduce((n, r) => n + r.authorised, 0);

  return (
    <>
      <PageHeader
        title="Employees"
        description={`${region.name}: ${filled} of ${authorised} authorised positions filled.`}
        actions={ctx.can("employee.manage", region.id) && <LinkButton variant="primary" href={`/r/${region.code}/employees/new`}>Add employee</LinkButton>}
      />
      <Panel title="Authorised positions" description="Headcount is capped per designation. A Super Admin can change the quotas." flush className="mb-6">
        <DataTable
          rows={hc}
          rowKey={(r) => r.designation_id}
          empty={{ title: "No positions configured" }}
          columns={[
            { key: "d", header: "Designation", cell: (r) => (
              <Link href={`/r/${region.code}/employees?designation=${r.designation_id}`} className="font-semibold text-steel underline">{r.designation}</Link>) },
            { key: "a", header: "Authorised", align: "right", cell: (r) => r.authorised },
            { key: "f", header: "Filled", align: "right", cell: (r) => r.filled },
            { key: "v", header: "Vacant", align: "right", cell: (r) =>
              r.authorised - r.filled > 0 ? <StatusTag tone="watch">{r.authorised - r.filled} vacant</StatusTag> : <StatusTag tone="ok">Full</StatusTag> },
          ]}
        />
      </Panel>
      <EmployeesView
        userId={ctx.userId}
        basePath={`/r/${region.code}/employees`}
        filters={filters}
        regionId={region.id}
        designations={opts.designations}
        branches={opts.branches}
      />
    </>
  );
}

void withUser;
