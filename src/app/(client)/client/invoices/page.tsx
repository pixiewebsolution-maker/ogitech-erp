import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard } from "lucide-react";
import { requireContext } from "@/lib/session";
import { withUser } from "@/lib/db";
import { listInvoices } from "@/modules/commercial/queries";
import { INVOICE_STATUS } from "@/modules/commercial/schema";
import { fmtDate, fmtMoney } from "@/lib/format";
import { Card, Chips, ClientHeading, ClientTable, Pill, toneToPill } from "@/components/client/parts";

export const metadata: Metadata = { title: "Invoices & Payments" };
export const dynamic = "force-dynamic";

export default async function ClientInvoices({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "" } = await searchParams;
  const ctx = await requireContext();
  const [{ rows }, totals] = await Promise.all([
    listInvoices(ctx.userId, { clientId: ctx.client!.id, status: status || undefined }),
    withUser(ctx.userId, (tx) => tx.one<{ outstanding: string; overdue: string; paid: string }>(
      `select coalesce(sum(total - paid_amount) filter (where status in ('issued','partially_paid')), 0)::text as outstanding,
              coalesce(sum(total - paid_amount) filter (where status in ('issued','partially_paid') and due_date < current_date), 0)::text as overdue,
              coalesce(sum(paid_amount), 0)::text as paid from invoices where client_id = $1`, [ctx.client!.id])),
  ]);
  return (
    <>
      <ClientHeading title="Invoices & Payments" description="Your invoices, what is outstanding, and the payments we have received." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {[["Outstanding", totals!.outstanding, ""], ["Overdue", totals!.overdue, Number(totals!.overdue) > 0 ? "text-[#b3261e]" : ""], ["Paid to date", totals!.paid, "text-[#1d7a4c]"]].map(([label, v, cls]) => (
          <div key={label} className="rounded-2xl border border-line bg-surface px-6 py-5 shadow-panel">
            <p className="text-[14.5px] text-ink-2">{label}</p>
            <p className={`mt-1 text-[28px] font-bold leading-none ${cls}`}>{fmtMoney(v)}</p>
          </div>
        ))}
      </div>
      <Chips base="/client/invoices" current={status} items={[{ value: "", label: "All" }, { value: "open", label: "Needs payment" }, { value: "paid", label: "Paid" }]} />
      <Card icon={<CreditCard size={24} strokeWidth={1.7} />} title="Invoices" flush>
        <ClientTable rows={rows} rowKey={(i) => i.id} empty={{ title: "No invoices yet", message: "An invoice is issued after your project is completed and verified." }}
          columns={[
            { key: "n", header: "Invoice", cell: (i) => <Link href={`/client/invoices/${i.id}`} className="font-semibold text-ink hover:text-steel hover:underline">{i.invoice_no}</Link> },
            { key: "p", header: "Project", cell: (i) => <span><span className="font-medium">{i.project_title}</span><span className="block text-[13px] text-ink-3">{i.project_code}</span></span> },
            { key: "d", header: "Due", className: "whitespace-nowrap", cell: (i) => <span className={i.overdue ? "font-semibold text-[#b3261e]" : "text-ink-2"}>{fmtDate(i.due_date)}{i.overdue ? " (overdue)" : ""}</span> },
            { key: "a", header: "Amount", align: "right", className: "whitespace-nowrap", cell: (i) => fmtMoney(i.total, true) },
            { key: "b", header: "Balance", align: "right", className: "whitespace-nowrap font-semibold", cell: (i) => fmtMoney(i.balance, true) },
            { key: "s", header: "Status", cell: (i) => <Pill tone={toneToPill(INVOICE_STATUS[i.status].tone)}>{INVOICE_STATUS[i.status].label}</Pill> },
          ]} />
      </Card>
    </>
  );
}
