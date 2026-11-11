import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { equipmentKpis } from "@/modules/equipment/queries";
import { EquipmentList, type EquipmentFilters } from "@/modules/equipment/components/equipment-list";
import { LinkButton, PageHeader, StatStrip } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Equipment" };
export const dynamic = "force-dynamic";

export default async function RegionEquipment({ params, searchParams }: { params: Promise<{ regionCode: string }>; searchParams: Promise<EquipmentFilters> }) {
  const { regionCode } = await params;
  const filters = await searchParams;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !ctx.can("equipment.read", region.id)) notFound();
  const k = await equipmentKpis(ctx.userId, region.id);
  const base = `/r/${region.code}/equipment`;
  const attention = k.cal_overdue + k.insp_overdue;
  return (
    <>
      <PageHeader title="Equipment" description={`${region.name} asset register. Every item has its own ID and QR code; the catalogue is shared company-wide but each region keeps its own register.`}
        actions={<>
          <LinkButton href={`${base}/transfers`}>Transfers</LinkButton>
          <LinkButton href={`${base}/utilisation`}>Utilisation</LinkButton>
          <LinkButton href={`${base}/labels`}>QR labels</LinkButton>
          {ctx.can("equipment.manage", region.id) && <LinkButton variant="primary" href={`${base}/new`}>Register equipment</LinkButton>}
        </>} />
      <StatStrip stats={[
        { label: "In register", value: k.total },
        { label: "Available", value: k.available, tone: "ok" },
        { label: "On projects today", value: k.assigned },
        { label: "Calibration / maintenance", value: k.under_calibration + k.under_maintenance + k.under_inspection, tone: k.under_calibration + k.under_maintenance ? "watch" : undefined },
        { label: "Overdue", value: attention, tone: attention ? "reject" : "ok", hint: attention ? `${k.cal_overdue} calibration · ${k.insp_overdue} inspection` : "Nothing overdue" },
        { label: "Due soon", value: k.cal_soon + k.insp_soon, tone: k.cal_soon + k.insp_soon ? "restrict" : undefined, hint: k.missing ? `${k.missing} with no certificate` : undefined },
      ]} />
      <EquipmentList userId={ctx.userId} basePath={base} regionId={region.id} filters={filters} rowBase={(r) => `${base}/${r.id}`} />
    </>
  );
}
