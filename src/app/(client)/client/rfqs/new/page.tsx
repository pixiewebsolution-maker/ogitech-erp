import type { Metadata } from "next";
import { requireContext } from "@/lib/session";
import { PageHeader, Panel } from "@/components/ui/primitives";
import { serviceCatalogue } from "@/modules/rfq/queries";
import { submitRfq } from "@/modules/rfq/actions";
import { RfqForm } from "@/modules/rfq/components/rfq-form";

export const metadata: Metadata = { title: "Submit RFQ" };
export const dynamic = "force-dynamic";

export default async function NewRfqPage() {
  const ctx = await requireContext();
  const services = await serviceCatalogue(ctx.userId);
  return (
    <>
      <PageHeader title="Submit a request for quotation" description="Tell us what you need. Head Office reviews every request and passes it to the regional team closest to your site." />
      <Panel><RfqForm action={submitRfq} services={services} /></Panel>
    </>
  );
}
