import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CreditCard, Landmark, Receipt } from "lucide-react";
import { requireContext } from "@/lib/session";
import { getInvoice } from "@/modules/commercial/queries";
import { clientShellCounts } from "@/modules/commercial/queries";
import { INVOICE_STATUS } from "@/modules/commercial/schema";
import { submitPaymentNotice } from "@/modules/commercial/actions";
import { PaymentNoticeForm } from "@/modules/commercial/components/pay-form";
import { fmtDate, fmtMoney } from "@/lib/format";
import { Alert } from "@/components/ui/primitives";
import { Card, ClientHeading, ClientTable, Fact, Pill, toneToPill } from "@/components/client/parts";

export const metadata: Metadata = { title: "Invoice" };
export const dynamic = "force-dynamic";

const METHOD: Record<string, string> = { bank_transfer: "Bank transfer", cheque: "Cheque", cash: "Cash", other: "Other" };
const NOTICE: Record<string, { label: string; tone: "amber" | "green" | "red" }> = { pending: { label: "Awaiting confirmation", tone: "amber" }, confirmed: { label: "Confirmed", tone: "green" }, rejected: { label: "Not confirmed", tone: "red" } };

export default async function ClientInvoice({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireContext();
  const d = await getInvoice(ctx.userId, id);
  if (!d || d.i.client_id !== ctx.client?.id) notFound();
  const shell = await clientShellCounts(ctx.userId, ctx.client!.id);
  const i = d.i; const s = INVOICE_STATUS[i.status];
  const open = ["issued", "partially_paid"].includes(i.status);
  const pending = d.notices.some((n) => n.status === "pending");
  const bank = shell.bank;

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/client/invoices" className="font-medium text-steel hover:underline">Invoices & Payments</Link></p>
      <ClientHeading title={`Invoice ${i.invoice_no}`} description={`${i.project_title} · ${i.project_code}`} actions={<Pill tone={toneToPill(s.tone)} className="h-9 px-4 text-sm">{s.label}</Pill>} />
      <div className="space-y-6">
        {i.overdue && <Alert tone="reject" title="This invoice is overdue">It was due on {fmtDate(i.due_date)}. Please arrange payment or contact Accounts.</Alert>}
        <Card icon={<Receipt size={24} strokeWidth={1.7} />} title="Summary">
          <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            <Fact label="Issued">{fmtDate(i.issue_date)}</Fact>
            <Fact label="Due">{fmtDate(i.due_date)}</Fact>
            <Fact label="Total (incl. VAT)">{fmtMoney(i.total, true)}</Fact>
            <Fact label="Paid">{fmtMoney(i.paid_amount, true)}</Fact>
            <Fact label="Balance"><span className="text-[18px] font-bold">{fmtMoney(i.balance, true)}</span></Fact>
          </dl>
        </Card>

        <Card icon={<CreditCard size={24} strokeWidth={1.7} />} title="Lines" flush>
          <ClientTable rows={d.items} rowKey={(l) => l.id} empty={{ title: "No lines" }}
            columns={[
              { key: "n", header: "#", className: "text-ink-3", cell: (l) => l.line_no },
              { key: "d", header: "Description", cell: (l) => <span className="font-medium">{l.description}</span> },
              { key: "q", header: "Qty", align: "right", className: "whitespace-nowrap", cell: (l) => `${Number(l.qty)} ${l.unit}` },
              { key: "p", header: "Unit price", align: "right", className: "whitespace-nowrap", cell: (l) => fmtMoney(l.unit_price, true) },
              { key: "t", header: "Amount", align: "right", className: "whitespace-nowrap font-medium", cell: (l) => fmtMoney(l.line_total, true) },
            ]} />
          <dl className="border-t border-line px-6 py-4 text-right text-[14.5px]">
            <div className="flex justify-end gap-10"><dt className="text-ink-2">Subtotal</dt><dd className="w-32">{fmtMoney(i.subtotal, true)}</dd></div>
            <div className="mt-1 flex justify-end gap-10"><dt className="text-ink-2">VAT {Number(i.vat_rate) * 100}%</dt><dd className="w-32">{fmtMoney(i.vat_amount, true)}</dd></div>
            <div className="mt-2 flex justify-end gap-10 font-bold text-ink"><dt>Total</dt><dd className="w-32 text-[17px]">{fmtMoney(i.total, true)}</dd></div>
          </dl>
        </Card>

        {d.payments.length > 0 && (
          <Card icon={<Receipt size={24} strokeWidth={1.7} />} title="Payments received" flush>
            <ClientTable rows={d.payments} rowKey={(p) => p.id} empty={{ title: "None" }}
              columns={[
                { key: "r", header: "Receipt", cell: (p) => <span className="font-semibold">{p.receipt_no}</span> },
                { key: "d", header: "Received", className: "whitespace-nowrap text-ink-2", cell: (p) => fmtDate(p.received_on) },
                { key: "m", header: "Method", className: "text-ink-2", cell: (p) => `${METHOD[p.method]}${p.reference ? ` · ${p.reference}` : ""}` },
                { key: "a", header: "Amount", align: "right", className: "whitespace-nowrap font-medium", cell: (p) => fmtMoney(p.amount, true) },
              ]} />
          </Card>
        )}

        {open && (
          <Card icon={<Landmark size={24} strokeWidth={1.7} />} title="Make a payment">
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
              <div>
                <h3 className="text-[16px] font-semibold text-ink">Pay by bank transfer</h3>
                {bank?.iban ? (
                  <dl className="mt-3 space-y-3 text-[15px]">
                    <Fact label="Bank">{bank.bank}</Fact><Fact label="Account name">{bank.account_name}</Fact>
                    <Fact label="IBAN"><span className="code">{bank.iban}</span></Fact><Fact label="Reference to quote"><span className="code">{i.invoice_no}</span></Fact>
                  </dl>
                ) : (
                  <p className="mt-2 text-[15px] text-ink-2">Our bank details have not been published here yet. Please contact Accounts for them, and quote <span className="code">{i.invoice_no}</span> as the reference.</p>
                )}
              </div>
              <div>
                <h3 className="text-[16px] font-semibold text-ink">Already paid? Let us know</h3>
                {pending && <div className="my-3"><Alert tone="watch">A payment notice is already waiting for confirmation.</Alert></div>}
                <div className="mt-3"><PaymentNoticeForm action={submitPaymentNotice.bind(null, i.id)} balance={i.balance} /></div>
              </div>
            </div>
          </Card>
        )}

        {d.notices.length > 0 && (
          <Card icon={<Receipt size={24} strokeWidth={1.7} />} title="Your payment notices" flush>
            <ClientTable rows={d.notices} rowKey={(n) => n.id} empty={{ title: "None" }}
              columns={[
                { key: "d", header: "Sent", className: "whitespace-nowrap text-ink-2", cell: (n) => fmtDate(n.created_at) },
                { key: "r", header: "Reference", cell: (n) => n.reference },
                { key: "a", header: "Amount", align: "right", className: "whitespace-nowrap font-medium", cell: (n) => fmtMoney(n.amount, true) },
                { key: "s", header: "Status", cell: (n) => <span><Pill tone={NOTICE[n.status].tone}>{NOTICE[n.status].label}</Pill>{n.review_note && <span className="mt-1 block text-[13px] text-ink-3">{n.review_note}</span>}</span> },
              ]} />
          </Card>
        )}
      </div>
    </>
  );
}
