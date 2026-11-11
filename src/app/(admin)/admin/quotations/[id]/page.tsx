import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { getQuotation } from "@/modules/commercial/queries";
import { serviceCatalogue } from "@/modules/rfq/queries";
import { QuoteStaff } from "@/modules/commercial/components/quote-staff";
import { PageHeader } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Quotation" };
export const dynamic = "force-dynamic";

export default async function AdminQuotation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireRole(["super_admin"]);
  const d = await getQuotation(ctx.userId, id);
  if (!d) notFound();
  const services = (await serviceCatalogue(ctx.userId)).map((s) => ({ code: s.code, name: s.name }));
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/admin/quotations" className="font-medium text-steel underline">All quotations</Link> · <Link href={`/admin/rfqs/${d.q.rfq_id}`} className="font-medium text-steel underline">{d.q.rfq_no}</Link></p>
      <PageHeader title="Quotation" description={`${d.q.client_name} · ${d.q.rfq_title} · ${d.q.region_code}`} />
      <QuoteStaff d={d} ctx={ctx} services={services} />
    </>
  );
}
