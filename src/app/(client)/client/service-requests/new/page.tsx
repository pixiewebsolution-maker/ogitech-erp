import type { Metadata } from "next";
import { requireContext } from "@/lib/session";
import { Panel } from "@/components/ui/primitives";
import { ClientHeading } from "@/components/client/parts";
import { serviceCatalogue } from "@/modules/rfq/queries";
import { submitServiceRequest } from "@/modules/rfq/actions";
import { listProjects } from "@/modules/commercial/queries";
import { RfqForm } from "@/modules/rfq/components/rfq-form";

export const metadata: Metadata = { title: "Request a service" };
export const dynamic = "force-dynamic";

export default async function NewServiceRequest() {
  const ctx = await requireContext();
  const [services, projects] = await Promise.all([serviceCatalogue(ctx.userId), listProjects(ctx.userId, { clientId: ctx.client!.id, limit: 100 })]);
  return (
    <>
      <ClientHeading title="Request a service" description="A follow-on or repeat service. It goes through the same review, so you always get a quotation before work starts." />
      <Panel className="rounded-2xl">
        <RfqForm action={submitServiceRequest} services={services} submitLabel="Send request" cancelHref="/client/service-requests"
          projects={projects.rows.map((p) => ({ id: p.id, label: `${p.project_code} · ${p.title}` }))} />
      </Panel>
    </>
  );
}
