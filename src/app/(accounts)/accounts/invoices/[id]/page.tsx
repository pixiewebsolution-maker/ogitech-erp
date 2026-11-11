import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getInvoice } from "@/modules/commercial/queries";
import { INVOICE_STATUS } from "@/modules/commercial/schema";
import { addInvoiceLine, issueInvoice, recordPayment, removeInvoiceLine, voidInvoice } from "@/modules/commercial/actions";
import { InvoiceLineForm, IssueForm, PaymentForm } from "@/modules/commercial/components/invoice-forms";
import { ConfirmButton } from "@/components/ui/form";
import { DataTable } from "@/components/ui/data-table";
import { PageHeader, Panel, StatusTag } from "@/components/ui/primitives";
import { fmtDate, fmtMoney } from "@/lib/format";

export const metadata: Metadata = { title: "Invoice" };
export const dynamic = "force-dynamic";

const METHOD: Record<string, string> = { bank_transfer: "Bank transfer", cheque: "Cheque", cash: "Cash", other: "Other" };

export default async function AccountsInvoice({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireContext();
  const d = await getInvoice(ctx.userId, id);
  if (!d) notFound();
  const i = d.i; const s = INVOICE_STATUS[i.status];
  const draft = i.status === "draft"; const open = ["issued", "partially_paid"].includes(i.status);

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/accounts/invoices" className="font-medium text-steel underline">All invoices</Link></p>
      <PageHeader title={`Invoice ${i.invoice_no}`} description={`${i.client_name} · ${i.project_title} · ${i.project_code}`}
        actions={<><StatusTag tone={i.overdue ? "reject" : s.tone}>{i.overdue ? "Overdue" : s.label}</StatusTag>
          {(draft || (open && Number(i.paid_amount) === 0)) && (
            <ConfirmButton variant="secondary" label="Void invoice" title="Void this invoice?" message="A voided invoice can no longer be paid or edited. The project can then be invoiced again." confirmLabel="Void invoice" action={voidInvoice.bind(null, i.id)} />)}</>} />
      <div className="space-y-6">
        <Panel title="Summary">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[["Region", i.region_code], ["Issued", fmtDate(i.issue_date)], ["Due", fmtDate(i.due_date)], ["Total (incl. VAT)", fmtMoney(i.total, true)], ["Balance", fmtMoney(i.balance, true)]].map(([l, v]) => (
              <div key={l}><dt className="label">{l}</dt><dd className="mt-0.5 text-sm font-medium">{v}</dd></div>
            ))}
          </dl>
          {i.notes && <p className="mt-4 text-sm text-ink-2">{i.notes}</p>}
        </Panel>

        <Panel title="Lines" description={draft ? "Starts from the accepted quotation. Edit, then issue." : undefined} flush>
          <DataTable rows={d.items} rowKey={(l) => l.id} empty={{ title: "No lines yet" }}
            columns={[
              { key: "n", header: "#", className: "text-ink-3", cell: (l) => l.line_no },
              { key: "d", header: "Description", cell: (l) => <span className="font-medium">{l.description}</span> },
              { key: "q", header: "Qty", align: "right", className: "whitespace-nowrap", cell: (l) => `${Number(l.qty)} ${l.unit}` },
              { key: "p", header: "Unit price", align: "right", className: "whitespace-nowrap", cell: (l) => fmtMoney(l.unit_price, true) },
              { key: "t", header: "Amount", align: "right", className: "whitespace-nowrap font-medium", cell: (l) => fmtMoney(l.line_total, true) },
              ...(draft ? [{ key: "x", header: "", align: "right" as const, cell: (l: typeof d.items[number]) => (
                <ConfirmButton variant="secondary" label="Remove" title="Remove this line?" message="The totals are recalculated." confirmLabel="Remove" action={removeInvoiceLine.bind(null, i.id, l.id)} />) }] : []),
            ]} />
          <dl className="border-t border-line px-5 py-4 text-right text-sm">
            <div className="flex justify-end gap-10"><dt className="text-ink-2">Subtotal</dt><dd className="w-32">{fmtMoney(i.subtotal, true)}</dd></div>
            <div className="mt-1 flex justify-end gap-10"><dt className="text-ink-2">VAT {Number(i.vat_rate) * 100}%</dt><dd className="w-32">{fmtMoney(i.vat_amount, true)}</dd></div>
            <div className="mt-2 flex justify-end gap-10 font-semibold"><dt>Total</dt><dd className="w-32 text-base">{fmtMoney(i.total, true)}</dd></div>
          </dl>
        </Panel>

        {draft && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Add a line"><InvoiceLineForm action={addInvoiceLine.bind(null, i.id)} /></Panel>
            <Panel title="Issue" description="The client is notified and can then pay or send a payment notice."><IssueForm action={issueInvoice.bind(null, i.id)} /></Panel>
          </div>
        )}

        {d.payments.length > 0 && (
          <Panel title="Payments and receipts" flush>
            <DataTable rows={d.payments} rowKey={(p) => p.id} empty={{ title: "None" }}
              columns={[
                { key: "r", header: "Receipt", cell: (p) => <span className="code">{p.receipt_no}</span> },
                { key: "d", header: "Received", cell: (p) => fmtDate(p.received_on) },
                { key: "m", header: "Method", className: "text-ink-2", cell: (p) => `${METHOD[p.method]}${p.reference ? ` · ${p.reference}` : ""}` },
                { key: "a", header: "Amount", align: "right", className: "whitespace-nowrap font-medium", cell: (p) => fmtMoney(p.amount, true) },
              ]} />
          </Panel>
        )}
        {open && <Panel title="Record a payment" description="Creates a numbered receipt and updates the invoice status."><PaymentForm action={recordPayment.bind(null, i.id)} balance={i.balance} /></Panel>}
      </div>
    </>
  );
}
