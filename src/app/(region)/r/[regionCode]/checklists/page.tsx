import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { TemplateListView } from "@/modules/checklists/components/template-views";

export const metadata: Metadata = { title: "Checklists" };
export const dynamic = "force-dynamic";

export default async function RegionChecklists({ params }: { params: Promise<{ regionCode: string }> }) {
  const { regionCode } = await params;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !(ctx.can("checklist.template.manage", region.id) || ctx.can("crew.manage", region.id))) notFound();
  return <TemplateListView userId={ctx.userId} base={`/r/${region.code}/checklists`} canManage={ctx.can("checklist.template.manage", region.id)} />;
}
