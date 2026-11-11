import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/ui/form";
import { Alert, PageHeader, StatusTag } from "@/components/ui/primitives";
import { requireContext } from "@/lib/session";
import { getRfq } from "@/modules/rfq/queries";
import { cancelRfq } from "@/modules/rfq/actions";
import { RFQ_STATUS, type RfqStatus } from "@/modules/rfq/schema";
import { RfqDetailView } from "@/modules/rfq/components/rfq-detail";
import { quotationsForRfq } from "@/modules/commercial/queries";

export const metadata: Metadata = { title: "RFQ" };
export const dynamic = "force-dynamic";

export default async function ClientRfqPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ submitted?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireContext();
  const d = await getRfq(ctx.userId, id);
  if (!d || d.r.client_id !== ctx.client?.id) notFound();
  const s = RFQ_STATUS[d.r.status as RfqStatus];
  const quotes = await quotationsForRfq(ctx.userId, id);
  const cancellable = ["submitted", "under_review"].includes(d.r.status);

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/client/rfqs" className="font-medium text-steel underline">My RFQs</Link></p>
      <PageHeader title={d.r.title} description={`${d.r.rfq_no} · ${s.client}`}
        actions={<>
          <StatusTag tone={s.tone}>{s.label}</StatusTag>
          {cancellable && (
            <ConfirmButton variant="secondary" label="Cancel request" title="Cancel this request?"
              message="Head Office will be told that you no longer need this work. You can submit a new RFQ at any time."
              confirmLabel="Cancel request" action={cancelRfq.bind(null, d.r.id)} />
          )}
        </>} />
      {sp.submitted && (
        <div className="mb-6"><Alert tone="ok" title="Request submitted">
          Thank you. Head Office has been notified and will review it shortly. You will see every change on this page and in your notifications.
        </Alert></div>
      )}
      {quotes.length > 0 && (
        <div className="mb-6"><Alert tone={d.r.status === "quoted" ? "info" : "neutral"} title={d.r.status === "quoted" ? "Your quotation is ready" : "Quotation"}>
          {quotes.map((q) => <span key={q.id} className="mr-4"><Link href={`/client/quotations/${q.id}`} className="font-semibold underline">{q.quote_no}</Link></span>)}
        </Alert></div>
      )}
      <RfqDetailView d={d} />
    </>
  );
}
