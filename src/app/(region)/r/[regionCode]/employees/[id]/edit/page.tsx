import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { PageHeader, Panel } from "@/components/ui/primitives";
import { employeeFormOptions, getEmployee } from "@/modules/employees/queries";
import { updateEmployee } from "@/modules/employees/actions";
import { EmployeeForm } from "@/modules/employees/components/employee-form";

export const metadata: Metadata = { title: "Edit employee" };
export const dynamic = "force-dynamic";

export default async function EditEmployeePage({ params }: { params: Promise<{ regionCode: string; id: string }> }) {
  const { regionCode, id } = await params;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  const detail = await getEmployee(ctx.userId, id);
  if (!region || !detail || detail.e.region_id !== region.id || !ctx.can("employee.manage", region.id)) notFound();
  const options = await employeeFormOptions(ctx.userId, region.id, id);
  const e = detail.e;

  return (
    <>
      <PageHeader title={`Edit ${e.full_name}`} description={`Employee ${e.employee_no} · ${region.name}`} />
      <Panel>
        <EmployeeForm action={updateEmployee.bind(null, id)} options={options} cancelHref={`/r/${region.code}/employees/${id}`}
          submitLabel="Save changes"
          initial={{ full_name: e.full_name, designation_id: e.designation_id, department_id: e.department_id, branch_id: e.branch_id,
            email: e.email, mobile: e.mobile, joining_date: e.joining_date, status: e.status,
            reporting_manager_id: e.reporting_manager_id, qualifications: e.qualifications }} />
      </Panel>
    </>
  );
}
