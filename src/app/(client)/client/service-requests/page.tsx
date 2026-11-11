import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Plus } from "lucide-react";
import { requireContext } from "@/lib/session";
import { listRfqs } from "@/modules/rfq/queries";
import { RFQ_STATUS, type RfqStatus } from "@/modules/rfq/schema";
import { fmtDate } from "@/lib/format";
import { LinkButton } from "@/components/ui/primitives";
import { Card, ClientHeading, ClientTable, Pill, toneToPill } from "@/components/client/parts";

export const metadata: Metadata = { title: "Service Requests" };
export const dynamic = "force-dynamic";

export default async function ClientServiceRequests() {
  const ctx = await requireContext();
  const { rows } = await listRfqs(ctx.userId, { clientId: ctx.client!.id, kind: "service_request" });
  return (
    <>
      <ClientHeading title="Service Requests" description="Ask for a repeat or follow-on service, for example a re-test or re-calibration, without starting from scratch."
        actions={<LinkButton href="/client/service-requests/new" variant="primary" className="h-11 rounded-xl"><Plus size={17} aria-hidden /> Request a Service</LinkButton>} />
      <Card icon={<BadgeCheck size={24} strokeWidth={1.7} />} title="Your service requests" flush>
        <ClientTable rows={rows} rowKey={(r) => r.id} empty={{ title: "No service requests yet", message: "Use Request a Service for work that follows on from a project." }}
          columns={[
            { key: "n", header: "Request", cell: (r) => <Link href={`/client/rfqs/${r.id}`} className="font-semibold text-ink hover:text-steel hover:underline">{r.rfq_no}</Link> },
            { key: "t", header: "Title", cell: (r) => <span className="font-medium">{r.title}</span> },
            { key: "s", header: "Services", className: "code text-[13px] text-ink-2", cell: (r) => r.services.join(", ") },
            { key: "d", header: "Submitted", className: "whitespace-nowrap text-ink-2", cell: (r) => fmtDate(r.submitted_at) },
            { key: "st", header: "Status", cell: (r) => <Pill tone={toneToPill(RFQ_STATUS[r.status as RfqStatus].tone)}>{RFQ_STATUS[r.status as RfqStatus].label}</Pill> },
          ]} />
      </Card>
    </>
  );
}
