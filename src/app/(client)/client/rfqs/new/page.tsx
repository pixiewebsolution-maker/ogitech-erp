import type { Metadata } from "next";
import { requireContext } from "@/lib/session";
import { PageHeader, Panel } from "@/components/ui/primitives";
import { serviceCatalogue } from "@/modules/rfq/queries";
import { submitRfq } from "@/modules/rfq/actions";
import { RfqForm } from "@/modules/rfq/components/rfq-form";

export const metadata: Metadata = { title: "Submit RFQ" };
export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function NewRfqPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireContext();
  const [services, sp] = await Promise.all([serviceCatalogue(ctx.userId), searchParams]);
  // ?family=NDT&q=lifting pre-filters the service picker (used by the dashboard's "Book a Service" cards).
  const family = one(sp.family).toUpperCase();
  const initialFamily = services.some((s) => s.family === family) ? family : "";
  const initialQuery = one(sp.q).slice(0, 80);
  return (
    <>
      <PageHeader title="Submit a request for quotation" description="Tell us what you need. Head Office reviews every request and passes it to the regional team closest to your site." />
      <Panel><RfqForm action={submitRfq} services={services} initialFamily={initialFamily} initialQuery={initialQuery} /></Panel>
    </>
  );
}
