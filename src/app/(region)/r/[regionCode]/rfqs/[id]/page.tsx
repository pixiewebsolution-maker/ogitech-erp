import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { getRfq } from "@/modules/rfq/queries";
import { RFQ_STATUS, type RfqStatus } from "@/modules/rfq/schema";
import { RfqDetailView } from "@/modules/rfq/components/rfq-detail";
import { quotationsForRfq } from "@/modules/commercial/queries";
import { QUOTE_STATUS } from "@/modules/commercial/schema";
import { startQuotation } from "@/modules/commercial/actions";
import { PlainAction } from "@/modules/commercial/components/quote-forms";
import { fmtMoney } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { PageHeader, Panel, StatusTag } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "RFQ" };
export const dynamic = "force-dynamic";

export default async function RegionRfq({ params }: { params: Promise<{ regionCode: string; id: string }> }) {
  const { regionCode, id } = await params;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  const d = await getRfq(ctx.userId, id);
  if (!region || !d || d.r.region_id !== region.id) notFound();
  const s = RFQ_STATUS[d.r.status as RfqStatus];
  const quotes = await quotationsForRfq(ctx.userId, id);
  const canEstimate = ctx.can("estimation.manage", region.id);
  const canStart = canEstimate && ["assigned", "in_estimation", "quoted"].includes(d.r.status) && !quotes.some((q) => ["draft", "pending_approval"].includes(q.status));

  return (
    <>
      <p className="mb-2 text-sm"><Link href={`/r/${region.code}/rfqs`} className="font-medium text-steel underline">All RFQs</Link></p>
      <PageHeader title={d.r.title} description={`${d.r.rfq_no} · ${d.r.client_name}`} actions={<StatusTag tone={s.tone}>{s.label}</StatusTag>} />
      <div className="mb-6">
        <Panel title="Quotation" description="Price this request. Head Office approves it before the client sees it." flush={quotes.length > 0}>
          {quotes.length > 0 && (
            <DataTable rows={quotes} rowKey={(q) => q.id} empty={{ title: "" }}
              columns={[
                { key: "n", header: "Quotation", cell: (q) => <Link href={`/r/${region.code}/quotations/${q.id}`} className="code text-steel underline">{q.quote_no}{q.version > 1 ? ` v${q.version}` : ""}</Link> },
                { key: "t", header: "Total (incl. VAT)", align: "right", cell: (q) => fmtMoney(q.total, true) },
                { key: "s", header: "Status", cell: (q) => <StatusTag tone={QUOTE_STATUS[q.status].tone}>{QUOTE_STATUS[q.status].label}</StatusTag> },
              ]} />
          )}
          {canStart && <div className={quotes.length ? "border-t border-line p-5" : ""}><PlainAction action={startQuotation.bind(null, d.r.id)} label={quotes.length ? "Start a new version" : "Start quotation"} hint={quotes.length ? undefined : "Creates a draft you can price line by line."} pending="Starting…" /></div>}
          {!quotes.length && !canStart && <p className="text-sm text-ink-2">No quotation has been prepared yet.</p>}
        </Panel>
      </div>
      <RfqDetailView d={d} staff />
    </>
  );
}
