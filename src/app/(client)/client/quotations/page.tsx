import type { Metadata } from "next";
import Link from "next/link";
import { Layers } from "lucide-react";
import { requireContext } from "@/lib/session";
import { listQuotations } from "@/modules/commercial/queries";
import { QUOTE_STATUS } from "@/modules/commercial/schema";
import { fmtDate, fmtMoney } from "@/lib/format";
import { Card, Chips, ClientHeading, ClientTable, Pill, toneToPill } from "@/components/client/parts";

export const metadata: Metadata = { title: "Quotations" };
export const dynamic = "force-dynamic";

export default async function ClientQuotations({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "" } = await searchParams;
  const ctx = await requireContext();
  const { rows } = await listQuotations(ctx.userId, { clientId: ctx.client!.id, status: status || undefined });
  return (
    <>
      <ClientHeading title="Quotations" description="Quotations prepared for your requests. Accept one to start the project." />
      <Chips base="/client/quotations" current={status} items={[{ value: "", label: "All" }, { value: "sent", label: "Awaiting your decision" }, { value: "accepted", label: "Accepted" }, { value: "rejected", label: "Rejected" }]} />
      <Card icon={<Layers size={24} strokeWidth={1.7} />} title="Your quotations" flush>
        <ClientTable rows={rows} rowKey={(q) => q.id} empty={{ title: "No quotations yet", message: "When we have priced one of your requests, the quotation appears here for your approval." }}
          columns={[
            { key: "n", header: "Quotation", cell: (q) => <Link href={`/client/quotations/${q.id}`} className="font-semibold text-ink hover:text-steel hover:underline">{q.quote_no}</Link> },
            { key: "t", header: "Request", cell: (q) => <span className="font-medium">{q.rfq_title}</span> },
            { key: "v", header: "Valid until", className: "whitespace-nowrap text-ink-2", cell: (q) => fmtDate(q.valid_until) },
            { key: "a", header: "Total (incl. VAT)", align: "right", className: "whitespace-nowrap font-semibold", cell: (q) => fmtMoney(q.total, true) },
            { key: "s", header: "Status", cell: (q) => <Pill tone={toneToPill(QUOTE_STATUS[q.status].tone)}>{QUOTE_STATUS[q.status].label}</Pill> },
          ]} />
      </Card>
    </>
  );
}
