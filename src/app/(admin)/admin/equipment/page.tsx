import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { listRegions } from "@/lib/regions";
import { equipmentKpis, listTransfers, regionComparison } from "@/modules/equipment/queries";
import { EquipmentList, type EquipmentFilters } from "@/modules/equipment/components/equipment-list";
import { DataTable } from "@/components/ui/data-table";
import { buttonClass, LinkButton, PageHeader, Panel, StatStrip } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Equipment" };
export const dynamic = "force-dynamic";

export default async function AdminEquipment({ searchParams }: { searchParams: Promise<EquipmentFilters> }) {
  const filters = await searchParams;
  const ctx = await requireRole(["super_admin"]);
  const regions = await listRegions(ctx.userId);
  const sel = regions.find((r) => r.code === filters.region);
  const [k, cmp, pending] = await Promise.all([
    equipmentKpis(ctx.userId, sel?.id), regionComparison(ctx.userId), listTransfers(ctx.userId, { status: "requested" }),
  ]);
  const overdue = k.cal_overdue + k.insp_overdue;
  return (
    <>
      <PageHeader title="Equipment" description="Every region’s asset register in one view. Each region owns and manages its own items; Head Office sees, compares and approves moves between them."
        actions={<>
          <LinkButton href="/admin/equipment/transfers">Transfers{pending.length ? ` (${pending.length})` : ""}</LinkButton>
          <LinkButton href="/admin/equipment/utilisation">Utilisation</LinkButton>
          <LinkButton href="/admin/equipment/catalogue">Catalogue</LinkButton>
        </>} />
      <StatStrip stats={[
        { label: sel ? `${sel.name} register` : "All regions", value: k.total },
        { label: "Available", value: k.available, tone: "ok" },
        { label: "On projects today", value: k.assigned },
        { label: "Calibration / maintenance", value: k.under_calibration + k.under_maintenance + k.under_inspection },
        { label: "Overdue", value: overdue, tone: overdue ? "reject" : "ok", hint: overdue ? `${k.cal_overdue} calibration · ${k.insp_overdue} inspection` : "Nothing overdue" },
        { label: "Due soon", value: k.cal_soon + k.insp_soon, tone: k.cal_soon + k.insp_soon ? "restrict" : undefined },
      ]} />

      <div className="mb-6">
        <Panel title="Region comparison" flush>
          <DataTable rows={cmp} rowKey={(r) => r.code} empty={{ title: "No regions" }}
            columns={[
              { key: "r", header: "Region", cell: (r) => <Link href={`/admin/equipment?region=${r.code}`} className="font-semibold text-steel underline">{r.name}</Link> },
              { key: "t", header: "In register", align: "right", cell: (r) => r.total },
              { key: "a", header: "Available", align: "right", cell: (r) => r.available },
              { key: "c", header: "In calibration", align: "right", cell: (r) => r.calibration },
              { key: "m", header: "In maintenance", align: "right", cell: (r) => r.maintenance },
              { key: "o", header: "Out of service", align: "right", cell: (r) => r.out },
              { key: "d", header: "Overdue", align: "right", cell: (r) => (Number(r.overdue) ? <span className="font-semibold text-reject">{r.overdue}</span> : "0") },
            ]} />
        </Panel>
      </div>

      <nav aria-label="Region" className="mb-4 flex flex-wrap gap-2">
        <Link href="/admin/equipment" className={buttonClass(!sel ? "primary" : "secondary")}>All regions</Link>
        {regions.map((r) => <Link key={r.id} href={`/admin/equipment?region=${r.code}`} className={buttonClass(sel?.id === r.id ? "primary" : "secondary")}>{r.name}</Link>)}
      </nav>
      <EquipmentList userId={ctx.userId} basePath="/admin/equipment" regionId={sel?.id} filters={filters} showRegion={!sel}
        lockedParams={sel ? { region: sel.code } : undefined} rowBase={(r) => `/r/${r.region_code}/equipment/${r.id}`} />
    </>
  );
}
