import type { Metadata } from "next";
import Link from "next/link";
import { requireContext } from "@/lib/session";
import { accountsOverview } from "@/modules/commercial/queries";
import { createInvoice } from "@/modules/commercial/actions";
import { PlainAction } from "@/modules/commercial/components/quote-forms";
import { fmtDate, fmtMoney } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { PageHeader, Panel, StatStrip } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Accounts" };
export const dynamic = "force-dynamic";

export default async function AccountsHome() {
  const ctx = await requireContext();
  const { totals: t, byRegion, requests } = await accountsOverview(ctx.userId);
  return (
    <>
      <PageHeader title="Head Office Accounts" description="Invoices, payments and receipts for all five regions, calculated from the records." />
      <StatStrip stats={[
        { label: "Invoiced", value: fmtMoney(t.invoiced), hint: "Issued, excluding drafts and voids" },
        { label: "Collected", value: fmtMoney(t.collected), tone: "ok" },
        { label: "Outstanding", value: fmtMoney(t.outstanding), tone: Number(t.outstanding) > 0 ? "watch" : "ok" },
        { label: "Overdue", value: fmtMoney(t.overdue), tone: Number(t.overdue) > 0 ? "reject" : "ok" },
        { label: "Payment notices", value: t.pending_notices, tone: Number(t.pending_notices) > 0 ? "watch" : "ok", hint: "Waiting for confirmation" },
      ]} />
      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <Panel title="Invoice requests" description="Projects whose completion a Branch Manager has verified. Prepare the invoice." flush>
          <DataTable rows={requests} rowKey={(r) => r.id} empty={{ title: "No requests waiting", message: "A Branch Manager raises one when a project is complete." }}
            columns={[
              { key: "c", header: "Project", cell: (r) => <span><span className="code">{r.project_code}</span><span className="block text-[13px] text-ink-3">{r.client_name}</span><span className="block text-[13px] text-ink-3">{r.quote_total ? `Quoted ${fmtMoney(r.quote_total)}` : ""} · requested {fmtDate(r.requested)}</span></span> },
              { key: "a", header: "", align: "right", cell: (r) => <PlainAction action={createInvoice.bind(null, r.id)} label="Create invoice" variant="secondary" pending="Creating…" /> },
            ]} />
        </Panel>
        <Panel title="Revenue by region" flush>
          <DataTable rows={byRegion} rowKey={(r) => r.code} empty={{ title: "No regions" }}
            columns={[
              { key: "r", header: "Region", cell: (r) => <span><span className="code">{r.code}</span> <span className="text-ink-2">{r.name}</span></span> },
              { key: "i", header: "Invoiced", align: "right", className: "whitespace-nowrap", cell: (r) => fmtMoney(r.invoiced) },
              { key: "c", header: "Collected", align: "right", className: "whitespace-nowrap", cell: (r) => fmtMoney(r.collected) },
              { key: "o", header: "Outstanding", align: "right", className: "whitespace-nowrap font-semibold", cell: (r) => fmtMoney(r.outstanding) },
            ]} />
        </Panel>
      </div>
      <p className="text-sm text-ink-2">Drafts waiting: {t.drafts}. <Link href="/accounts/invoices" className="font-medium text-steel underline">Open invoices</Link></p>
    </>
  );
}
