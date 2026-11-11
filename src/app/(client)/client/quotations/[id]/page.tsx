import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { requireContext } from "@/lib/session";
import { getQuotation } from "@/modules/commercial/queries";
import { QUOTE_STATUS } from "@/modules/commercial/schema";
import { decideQuotation } from "@/modules/commercial/actions";
import { DecisionPanel } from "@/modules/commercial/components/decision-forms";
import { QuoteLines } from "@/modules/commercial/components/quote-view";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/primitives";
import { Card, ClientHeading, Fact, Pill, toneToPill } from "@/components/client/parts";

export const metadata: Metadata = { title: "Quotation" };
export const dynamic = "force-dynamic";

export default async function ClientQuotation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireContext();
  const d = await getQuotation(ctx.userId, id);
  if (!d || d.q.client_id !== ctx.client?.id) notFound();
  const q = d.q; const s = QUOTE_STATUS[q.status];

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/client/quotations" className="font-medium text-steel hover:underline">Quotations</Link></p>
      <ClientHeading title={`Quotation ${q.quote_no}`} description={q.rfq_title} actions={<Pill tone={toneToPill(s.tone)} className="h-9 px-4 text-sm">{s.label}</Pill>} />
      <div className="space-y-6">
        {q.status === "accepted" && d.project && (
          <Alert tone="ok" title="You accepted this quotation">
            Project <Link href={`/client/projects/${d.project.id}`} className="font-semibold underline">{d.project.project_code}</Link> was created{q.decided_at ? ` on ${fmtDateTime(q.decided_at)}` : ""}.
          </Alert>
        )}
        {q.status === "rejected" && <Alert tone="neutral" title="You rejected this quotation">{q.decision_note}</Alert>}
        <Card icon={<FileText size={24} strokeWidth={1.7} />} title="Summary">
          <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <Fact label="Quotation no.">{q.quote_no}{q.version > 1 ? ` (v${q.version})` : ""}</Fact>
            <Fact label="Request"><Link href={`/client/rfqs/${q.rfq_id}`} className="text-steel hover:underline">{q.rfq_no}</Link></Fact>
            <Fact label="Issued">{fmtDate(q.sent_at)}</Fact>
            <Fact label="Valid until">{fmtDate(q.valid_until)}</Fact>
          </dl>
        </Card>
        <Card icon={<FileText size={24} strokeWidth={1.7} />} title="Scope and price" flush><QuoteLines items={d.items} q={q} /></Card>
        {q.terms && <Card icon={<FileText size={24} strokeWidth={1.7} />} title="Terms"><p className="max-w-[75ch] whitespace-pre-line text-[15px] text-ink-2">{q.terms}</p></Card>}
        {q.status === "sent" && (
          <Card icon={<FileText size={24} strokeWidth={1.7} />} title="Your decision">
            <DecisionPanel accept={decideQuotation.bind(null, q.id, "accepted")} reject={decideQuotation.bind(null, q.id, "rejected")} />
          </Card>
        )}
      </div>
    </>
  );
}
