import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Plus } from "lucide-react";
import { requireContext } from "@/lib/session";
import { listRfqs } from "@/modules/rfq/queries";
import { RFQ_STATUS, type RfqStatus } from "@/modules/rfq/schema";
import { fmtDate } from "@/lib/format";
import { LinkButton } from "@/components/ui/primitives";
import { Card, Chips, ClientHeading, ClientTable, Pill, toneToPill } from "@/components/client/parts";

export const metadata: Metadata = { title: "My RFQs" };
export const dynamic = "force-dynamic";

export default async function ClientRfqs({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const { q, status = "" } = await searchParams;
  const ctx = await requireContext();
  const { rows } = await listRfqs(ctx.userId, { clientId: ctx.client!.id, kind: "rfq", q, status: status || undefined });
  return (
    <>
      <ClientHeading title="My RFQs" description="Every request for quotation you have sent us and where it stands."
        actions={<LinkButton href="/client/rfqs/new" variant="primary" className="h-11 rounded-xl"><Plus size={17} aria-hidden /> Submit New RFQ</LinkButton>} />
      <Chips base="/client/rfqs" current={status} items={[{ value: "", label: "All" }, { value: "open", label: "Open" }, { value: "quoted", label: "Quotation ready" }, { value: "accepted", label: "Accepted" }, { value: "declined", label: "Declined" }]} />
      <Card icon={<FileText size={24} strokeWidth={1.7} />} title={q ? `Results for “${q}”` : "Your RFQs"} flush>
        <ClientTable rows={rows} rowKey={(r) => r.id} empty={{ title: "No RFQs found", message: "Submit a request and it will appear here with its progress." }}
          columns={[
            { key: "n", header: "RFQ No.", cell: (r) => <Link href={`/client/rfqs/${r.id}`} className="font-semibold text-ink hover:text-steel hover:underline">{r.rfq_no}</Link> },
            { key: "t", header: "Title", cell: (r) => <span className="font-medium">{r.title}</span> },
            { key: "s", header: "Services", className: "code text-[13px] text-ink-2", cell: (r) => r.services.slice(0, 3).join(", ") + (r.services.length > 3 ? ` +${r.services.length - 3}` : "") },
            { key: "d", header: "Submitted", className: "whitespace-nowrap text-ink-2", cell: (r) => fmtDate(r.submitted_at) },
            { key: "st", header: "Status", cell: (r) => <Pill tone={toneToPill(RFQ_STATUS[r.status as RfqStatus].tone)}>{RFQ_STATUS[r.status as RfqStatus].label}</Pill> },
          ]} />
      </Card>
    </>
  );
}
