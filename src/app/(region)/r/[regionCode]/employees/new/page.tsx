import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { PageHeader, Panel } from "@/components/ui/primitives";
import { employeeFormOptions } from "@/modules/employees/queries";
import { createEmployee } from "@/modules/employees/actions";
import { EmployeeForm } from "@/modules/employees/components/employee-form";

export const metadata: Metadata = { title: "Add employee" };
export const dynamic = "force-dynamic";

export default async function NewEmployeePage({ params }: { params: Promise<{ regionCode: string }> }) {
  const { regionCode } = await params;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !ctx.can("employee.manage", region.id)) notFound();
  const options = await employeeFormOptions(ctx.userId, region.id);

  return (
    <>
      <PageHeader title="Add employee" description={`${region.name}. The employee number is generated automatically.`} />
      <Panel>
        <EmployeeForm action={createEmployee.bind(null, region.code)} options={options}
          cancelHref={`/r/${region.code}/employees`} submitLabel="Add employee" />
      </Panel>
    </>
  );
}
