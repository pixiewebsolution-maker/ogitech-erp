import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { withUser } from "@/lib/db";
import { PageHeader, Panel, StatusTag } from "@/components/ui/primitives";
import { getRfq } from "@/modules/rfq/queries";
import { assignRfq, declineRfq, startReview } from "@/modules/rfq/admin-actions";
import { RFQ_STATUS, type RfqStatus } from "@/modules/rfq/schema";
import { RfqDetailView } from "@/modules/rfq/components/rfq-detail";
import { AssignForm, DeclineForm, StartReviewForm } from "@/modules/rfq/components/triage-forms";
import { quotationsForRfq } from "@/modules/commercial/queries";
import { QUOTE_STATUS } from "@/modules/commercial/schema";
import { fmtMoney } from "@/lib/format";

export const metadata: Metadata = { title: "RFQ" };
export const dynamic = "force-dynamic";

export default async function AdminRfqPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireRole(["super_admin"]);
  const d = await getRfq(ctx.userId, id);
  if (!d) notFound();
  const s = RFQ_STATUS[d.r.status as RfqStatus];
  const quotes = await quotationsForRfq(ctx.userId, id);
  const canDecline = ["submitted", "under_review", "assigned", "in_estimation", "quoted"].includes(d.r.status);

  const refs = d.r.status === "under_review"
    ? await withUser(ctx.userId, async (tx) => ({
        regions: await tx.rows<{ id: string; name: string }>(`select id, name from regions where is_active order by sort_order`),
        managers: await tx.rows<{ id: string; name: string; region_id: string }>(
          `select e.id, e.full_name || ' (' || e.employee_no || ')' as name, e.region_id
             from employees e join designations d on d.id = e.designation_id
            where d.name = 'Branch Manager' and e.status in ('active','on_leave') order by e.full_name`),
      }))
    : null;

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/admin/rfqs" className="font-medium text-steel underline">All RFQs</Link></p>
      <PageHeader title={d.r.title} description={`${d.r.rfq_no} · ${d.r.client_name} (${d.r.client_no})`} actions={<StatusTag tone={s.tone}>{s.label}</StatusTag>} />

      {(d.r.status === "submitted" || refs || canDecline) && (
        <div className="mb-6 grid gap-6 lg:grid-cols-2">
          {d.r.status === "submitted" && <Panel title="Receive"><StartReviewForm action={startReview.bind(null, d.r.id)} /></Panel>}
          {refs && <Panel title="Assign to a region" description="The client becomes part of this region. The Branch Manager is notified."><AssignForm action={assignRfq.bind(null, d.r.id)} regions={refs.regions} managers={refs.managers} /></Panel>}
          {canDecline && <Panel title="Decline" description="Only if the work cannot be taken."><DeclineForm action={declineRfq.bind(null, d.r.id)} /></Panel>}
        </div>
      )}
      {quotes.length > 0 && (
        <Panel title="Quotations" className="mb-6">
          <ul className="space-y-2 text-sm">{quotes.map((q) => (
            <li key={q.id} className="flex items-center gap-3"><Link href={`/admin/quotations/${q.id}`} className="code text-steel underline">{q.quote_no}{q.version > 1 ? ` v${q.version}` : ""}</Link><StatusTag tone={QUOTE_STATUS[q.status].tone}>{QUOTE_STATUS[q.status].label}</StatusTag><span className="text-ink-2">{fmtMoney(q.total, true)}</span></li>))}</ul>
        </Panel>
      )}
      <RfqDetailView d={d} staff />
    </>
  );
}
