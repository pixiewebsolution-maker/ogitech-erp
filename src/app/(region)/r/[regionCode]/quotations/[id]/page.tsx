import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { getQuotation } from "@/modules/commercial/queries";
import { serviceCatalogue } from "@/modules/rfq/queries";
import { QuoteStaff } from "@/modules/commercial/components/quote-staff";
import { PageHeader } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Quotation" };
export const dynamic = "force-dynamic";

export default async function RegionQuotation({ params }: { params: Promise<{ regionCode: string; id: string }> }) {
  const { regionCode, id } = await params;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  const d = await getQuotation(ctx.userId, id);
  if (!region || !d || d.q.region_id !== region.id) notFound();
  const services = (await serviceCatalogue(ctx.userId)).map((s) => ({ code: s.code, name: s.name }));
  return (
    <>
      <p className="mb-2 text-sm"><Link href={`/r/${region.code}/rfqs/${d.q.rfq_id}`} className="font-medium text-steel underline">Back to {d.q.rfq_no}</Link></p>
      <PageHeader title="Quotation" description={d.q.rfq_title} />
      <QuoteStaff d={d} ctx={ctx} services={services} />
    </>
  );
}
