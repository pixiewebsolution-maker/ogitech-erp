import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { PageHeader } from "@/components/ui/primitives";
import { RfqList } from "@/modules/rfq/components/rfq-list";

export const metadata: Metadata = { title: "RFQs" };
export const dynamic = "force-dynamic";

export default async function RegionRfqs({ params, searchParams }: { params: Promise<{ regionCode: string }>; searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const { regionCode } = await params;
  const filters = await searchParams;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !ctx.can("rfq.read", region.id)) notFound();
  return (
    <>
      <PageHeader title="RFQs" description={`Requests Head Office has assigned to ${region.name}. Prepare the quotation, then send it to Head Office for approval.`} />
      <RfqList userId={ctx.userId} basePath={`/r/${region.code}/rfqs`} rowBase={`/r/${region.code}/rfqs`} filters={filters} showClient />
    </>
  );
}
