import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { withUser } from "@/lib/db";
import { fmtNumber } from "@/lib/format";
import { ConfirmButton } from "@/components/ui/form";
import { PageHeader, Panel, StatusTag } from "@/components/ui/primitives";
import { addBranch, createRegion, setBranchActive, setRegionActive } from "@/modules/admin/actions";
import { NameForm } from "@/modules/admin/components/admin-forms";

export const metadata: Metadata = { title: "Regions" };
export const dynamic = "force-dynamic";

type Region = { id: string; code: string; short_code: string; name: string; is_active: boolean; employees: string };
type Branch = { id: string; region_id: string; name: string; is_active: boolean; employees: string };

export default async function RegionsPage() {
  const ctx = await requireRole(["super_admin"]);
  const { regions, branches, headOffice } = await withUser(ctx.userId, async (tx) => ({
    regions: await tx.rows<Region>(
      `select r.id, r.code, r.short_code, r.name, r.is_active,
              (select count(*) from employees e where e.region_id = r.id and e.status in ('active','on_leave','suspended'))::text as employees
         from regions r order by r.sort_order`),
    branches: await tx.rows<Branch>(
      `select b.id, b.region_id, b.name, b.is_active,
              (select count(*) from employees e where e.branch_id = b.id and e.status in ('active','on_leave','suspended'))::text as employees
         from branches b where b.region_id is not null order by b.name`),
    headOffice: await tx.one<{ name: string }>(`select name from branches where is_head_office`),
  }));
  const canManage = ctx.can("region.manage", null);

  return (
    <>
      <PageHeader title="Regions" description={`Each region is an independent environment under one Super Admin. Head Office: ${headOffice?.name ?? "not set"}.`} />
      <div className="space-y-6">
        {regions.map((r) => {
          const cities = branches.filter((b) => b.region_id === r.id);
          return (
            <Panel key={r.id}
              title={`${r.name}`}
              description={`${r.code} · project code ${r.short_code} · ${fmtNumber(r.employees)} employees`}
              actions={<div className="flex items-center gap-2">
                <StatusTag tone={r.is_active ? "ok" : "neutral"}>{r.is_active ? "Active" : "Inactive"}</StatusTag>
                <Link href={`/r/${r.code}`} className="text-sm font-medium text-steel underline">Open</Link>
                {canManage && (
                  <ConfirmButton variant="secondary" label={r.is_active ? "Disable" : "Enable"}
                    title={r.is_active ? `Disable ${r.name}?` : `Enable ${r.name}?`}
                    message={r.is_active ? "A disabled region cannot receive new work. It can only be disabled when it has no active employees." : "The region becomes available again."}
                    confirmLabel={r.is_active ? "Disable region" : "Enable region"} action={setRegionActive.bind(null, r.id, !r.is_active)} />
                )}
              </div>}>
              <ul className="flex flex-wrap gap-2">
                {cities.map((b) => (
                  <li key={b.id} className={`flex items-center gap-2 rounded-control border py-1 pl-3 text-sm ${b.is_active ? "border-line bg-sunken" : "border-line bg-surface text-ink-3"} ${canManage ? "pr-1.5" : "pr-3"}`}>
                    <span className="font-medium">{b.name}</span>
                    <span className="text-[13px] text-ink-3">{b.employees}</span>
                    {canManage && (
                      <ConfirmButton variant="secondary" label={b.is_active ? "Disable" : "Enable"}
                        title={`${b.is_active ? "Disable" : "Enable"} ${b.name}?`}
                        message={b.is_active ? "Employees can no longer be based here. Only possible when nobody is based in this city." : "Employees can be based here again."}
                        confirmLabel={b.is_active ? "Disable city" : "Enable city"} action={setBranchActive.bind(null, b.id, !b.is_active)} />
                    )}
                  </li>
                ))}
              </ul>
              {canManage && <div className="mt-5 border-t border-line pt-5"><NameForm action={addBranch.bind(null, r.id)} label="Add a city" submit="Add city" placeholder="City name" /></div>}
            </Panel>
          );
        })}
        {canManage && (
          <Panel title="Create a region" description="The code and project code are assigned automatically. The new region starts with the same authorised positions as the first region.">
            <NameForm action={createRegion} label="Region name" submit="Create region" placeholder="e.g. Islands Region" />
          </Panel>
        )}
      </div>
    </>
  );
}
