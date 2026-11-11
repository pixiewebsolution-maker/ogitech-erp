import Link from "next/link";
import { DataTable } from "@/components/ui/data-table";
import { Button, buttonClass, Input, Panel, Select, StatusTag } from "@/components/ui/primitives";
import { fmtNumber } from "@/lib/format";
import { listEmployees, PAGE_SIZE, type EmployeeFilters } from "../queries";
import { EMPLOYEE_STATUSES, STATUS_LABEL, statusTone } from "../schema";

export type Filters = { q?: string; designation?: string; status?: string; region?: string; branch?: string; page?: string };

/** Shared by the regional workspace and the Super Admin consolidated list. */
export async function EmployeesView({ userId, basePath, filters, regionId, regions, designations, branches }: {
  userId: string;
  basePath: string;                       // e.g. /r/REG-001/employees or /admin/employees
  filters: Filters;
  regionId?: string | null;               // fixed region (regional workspace)
  regions?: { id: string; name: string; code: string }[]; // region filter (admin)
  designations: { id: string; name: string }[];
  branches?: { id: string; name: string }[];
}) {
  const f: EmployeeFilters = {
    regionId: regionId ?? (filters.region || null),
    q: filters.q, designationId: filters.designation || undefined, status: filters.status || undefined,
    branchId: filters.branch || undefined, page: Number(filters.page) || 1,
  };
  const { rows, total, page } = await listEmployees(userId, f);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = (p: number) => {
    const sp = new URLSearchParams(Object.entries(filters).filter(([k, v]) => v && k !== "page") as [string, string][]);
    sp.set("page", String(p));
    return `${basePath}?${sp.toString()}`;
  };

  return (
    <>
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3 rounded-panel border border-line bg-surface p-4 shadow-panel">
        <label className="min-w-[14rem] flex-1">
          <span className="label">Search</span>
          <Input name="q" defaultValue={filters.q ?? ""} placeholder="Name or employee number" className="mt-1" />
        </label>
        {regions && (
          <label className="w-48">
            <span className="label">Region</span>
            <Select name="region" defaultValue={filters.region ?? ""} className="mt-1">
              <option value="">All regions</option>
              {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </label>
        )}
        {branches && (
          <label className="w-44">
            <span className="label">City</span>
            <Select name="branch" defaultValue={filters.branch ?? ""} className="mt-1">
              <option value="">All cities</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </label>
        )}
        <label className="w-56">
          <span className="label">Designation</span>
          <Select name="designation" defaultValue={filters.designation ?? ""} className="mt-1">
            <option value="">All designations</option>
            {designations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </label>
        <label className="w-40">
          <span className="label">Status</span>
          <Select name="status" defaultValue={filters.status ?? ""} className="mt-1">
            <option value="">All statuses</option>
            {EMPLOYEE_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </Select>
        </label>
        <Button type="submit" variant="primary">Apply</Button>
        <Link href={basePath} className={buttonClass("ghost")}>Clear</Link>
      </form>

      <Panel flush>
        <DataTable
          rows={rows}
          rowKey={(r) => r.id}
          empty={{ title: "No employees match", message: "Change the filters, or add an employee." }}
          columns={[
            { key: "no", header: "No.", cell: (r) => <span className="code text-ink-2">{r.employee_no}</span> },
            { key: "name", header: "Name", cell: (r) => (
              <Link href={`/r/${r.region_code}/employees/${r.id}`} className="font-semibold text-steel underline">{r.full_name}</Link>) },
            { key: "designation", header: "Designation", cell: (r) => r.designation },
            { key: "department", header: "Department", className: "text-ink-2", cell: (r) => r.department },
            ...(regions ? [{ key: "region", header: "Region", cell: (r: typeof rows[number]) => <span className="code">{r.region_code}</span> }] : []),
            { key: "branch", header: "City", cell: (r) => r.branch },
            { key: "certs", header: "Certificates", cell: (r) =>
              Number(r.expired_certs) > 0 ? <StatusTag tone="reject">{r.expired_certs} expired</StatusTag>
              : Number(r.expiring_certs) > 0 ? <StatusTag tone="restrict">{r.expiring_certs} expiring</StatusTag>
              : <span className="text-ink-3">—</span> },
            { key: "status", header: "Status", cell: (r) => <StatusTag tone={statusTone(r.status)}>{STATUS_LABEL[r.status as keyof typeof STATUS_LABEL]}</StatusTag> },
          ]}
        />
      </Panel>
      <div className="mt-4 flex items-center justify-between text-sm text-ink-2">
        <span>{fmtNumber(total)} employee{total === 1 ? "" : "s"} · page {page} of {pages}</span>
        <div className="flex gap-2">
          {page > 1 && <Link className={buttonClass("secondary")} href={link(page - 1)}>Previous</Link>}
          {page < pages && <Link className={buttonClass("secondary")} href={link(page + 1)}>Next</Link>}
        </div>
      </div>
    </>
  );
}
