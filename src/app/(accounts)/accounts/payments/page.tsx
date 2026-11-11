import type { Metadata } from "next";
import Link from "next/link";
import { requireContext } from "@/lib/session";
import { pendingNotices } from "@/modules/commercial/queries";
import { reviewNotice } from "@/modules/commercial/actions";
import { PlainAction } from "@/modules/commercial/components/quote-forms";
import { RejectNoticeForm } from "@/modules/commercial/components/invoice-forms";
import { fmtDate, fmtMoney } from "@/lib/format";
import { EmptyState, PageHeader, Panel } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Payment notices" };
export const dynamic = "force-dynamic";

export default async function PaymentNotices() {
  const ctx = await requireContext();
  const rows = await pendingNotices(ctx.userId);
  return (
    <>
      <PageHeader title="Payment notices" description="Clients tell us when they have paid. Check the bank, then confirm, which records the payment and issues a receipt, or reject with a reason." />
      {rows.length === 0 ? <Panel><EmptyState title="No notices waiting">When a client reports a payment from their portal, it appears here.</EmptyState></Panel> : (
        <div className="space-y-4">
          {rows.map((n) => (
            <Panel key={n.id} title={`${n.client_name} · ${fmtMoney(n.amount, true)}`} description={`Invoice ${n.invoice_no} · balance ${fmtMoney(n.balance, true)} · reference ${n.reference} · paid ${fmtDate(n.paid_on)}`}>
              <div className="grid gap-6 lg:grid-cols-[auto_1fr] lg:items-end">
                <div className="space-y-2">
                  {n.proof_file_id && <p className="text-sm"><a href={`/api/files/${n.proof_file_id}`} target="_blank" rel="noreferrer" className="font-medium text-steel underline">Open the bank slip</a></p>}
                  <PlainAction action={reviewNotice.bind(null, n.id, "confirmed")} label="Confirm and record payment" pending="Recording…" />
                </div>
                <RejectNoticeForm action={reviewNotice.bind(null, n.id, "rejected")} />
              </div>
              <p className="mt-3 text-sm"><Link href={`/accounts/invoices/${n.invoice_id}`} className="font-medium text-steel underline">Open the invoice</Link></p>
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}
