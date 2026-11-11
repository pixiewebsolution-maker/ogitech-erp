import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { UtilisationReport } from "@/modules/equipment/components/utilisation-report";
import { PageHeader } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Equipment utilisation" };
export const dynamic = "force-dynamic";

export default async function Utilisation({ params, searchParams }: { params: Promise<{ regionCode: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { regionCode } = await params;
  const sp = await searchParams;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !ctx.can("equipment.read", region.id)) notFound();
  const base = `/r/${region.code}/equipment`;
  return (
    <>
      <p className="mb-2 text-sm"><Link href={base} className="font-medium text-steel underline">All equipment</Link></p>
      <PageHeader title="Equipment utilisation" description={`${region.name}. Days each item was allocated to a project. Idle items are the ones to redeploy or transfer.`} />
      <UtilisationReport userId={ctx.userId} regionId={region.id} basePath={`${base}/utilisation`} sp={sp} rowBase={(r) => `${base}/${r.id}`} />
    </>
  );
}
