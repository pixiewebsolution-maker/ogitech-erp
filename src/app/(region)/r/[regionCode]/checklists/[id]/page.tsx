import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { TemplateEditorView } from "@/modules/checklists/components/template-views";

export const metadata: Metadata = { title: "Checklist" };
export const dynamic = "force-dynamic";

export default async function RegionChecklist({ params }: { params: Promise<{ regionCode: string; id: string }> }) {
  const { regionCode, id } = await params;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !(ctx.can("checklist.template.manage", region.id) || ctx.can("crew.manage", region.id))) notFound();
  return <TemplateEditorView userId={ctx.userId} id={id} base={`/r/${region.code}/checklists`} canManage={ctx.can("checklist.template.manage", region.id)} />;
}
