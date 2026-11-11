import type { Metadata } from "next";
import Link from "next/link";
import { requireContext } from "@/lib/session";
import { listInvoices } from "@/modules/commercial/queries";
import { INVOICE_STATUS } from "@/modules/commercial/schema";
import { fmtDate, fmtMoney } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { Button, buttonClass, Input, PageHeader, Panel, Select, StatusTag } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Invoices" };
export const dynamic = "force-dynamic";

export default async function AccountsInvoices({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const { q, status } = await searchParams;
  const ctx = await requireContext();
  const { rows } = await listInvoices(ctx.userId, { q, status });
  return (
    <>
      <PageHeader title="Invoices" description="Every invoice across all regions. Create one from an invoice request on the overview." />
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3 rounded-panel border border-line bg-surface p-4 shadow-panel">
        <label className="min-w-[14rem] flex-1"><span className="label">Search</span><Input name="q" defaultValue={q ?? ""} placeholder="Invoice number, project code or client" className="mt-1" /></label>
        <label className="w-48"><span className="label">Status</span>
          <Select name="status" defaultValue={status ?? ""} className="mt-1"><option value="">All</option><option value="open">Needs payment</option>{Object.entries(INVOICE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></label>
        <Button type="submit" variant="primary">Apply</Button>
        <Link href="/accounts/invoices" className={buttonClass("ghost")}>Clear</Link>
      </form>
      <Panel flush>
        <DataTable rows={rows} rowKey={(i) => i.id} empty={{ title: "No invoices", message: "Create one from an invoice request." }}
          columns={[
            { key: "n", header: "Invoice", cell: (i) => <Link href={`/accounts/invoices/${i.id}`} className="code text-steel underline">{i.invoice_no}</Link> },
            { key: "c", header: "Client", cell: (i) => i.client_name },
            { key: "p", header: "Project", cell: (i) => <span className="code text-[13px]">{i.project_code}</span> },
            { key: "r", header: "Region", cell: (i) => <span className="code">{i.region_code}</span> },
            { key: "d", header: "Due", className: "whitespace-nowrap", cell: (i) => <span className={i.overdue ? "font-semibold text-reject" : "text-ink-2"}>{fmtDate(i.due_date)}</span> },
            { key: "a", header: "Total", align: "right", className: "whitespace-nowrap", cell: (i) => fmtMoney(i.total, true) },
            { key: "b", header: "Balance", align: "right", className: "whitespace-nowrap font-semibold", cell: (i) => fmtMoney(i.balance, true) },
            { key: "s", header: "Status", cell: (i) => <StatusTag tone={i.overdue ? "reject" : INVOICE_STATUS[i.status].tone}>{i.overdue ? "Overdue" : INVOICE_STATUS[i.status].label}</StatusTag> },
          ]} />
      </Panel>
    </>
  );
}
