import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { listQuotations } from "@/modules/commercial/queries";
import { QUOTE_STATUS } from "@/modules/commercial/schema";
import { fmtDate, fmtMoney } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { buttonClass, PageHeader, Panel, StatusTag } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Quotations" };
export const dynamic = "force-dynamic";

export default async function AdminQuotations({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "" } = await searchParams;
  const ctx = await requireRole(["super_admin"]);
  const { rows } = await listQuotations(ctx.userId, { status: status || undefined });
  const chips = [["", "All"], ["pending", "Awaiting my approval"], ["sent", "With client"], ["accepted", "Accepted"], ["rejected", "Rejected"]];
  return (
    <>
      <PageHeader title="Quotations" description="Prepared by the regions. Review the price and issue it to the client, or return it for revision." />
      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-2">
        {chips.map(([v, l]) => <Link key={v} href={v ? `/admin/quotations?status=${v}` : "/admin/quotations"} className={buttonClass(status === v ? "primary" : "secondary")}>{l}</Link>)}
      </nav>
      <Panel flush>
        <DataTable rows={rows} rowKey={(q) => q.id} empty={{ title: "No quotations", message: "Regions prepare them from the RFQs you assign." }}
          columns={[
            { key: "n", header: "Quotation", cell: (q) => <Link href={`/admin/quotations/${q.id}`} className="code text-steel underline">{q.quote_no}</Link> },
            { key: "c", header: "Client", cell: (q) => q.client_name },
            { key: "t", header: "Request", cell: (q) => <span className="font-medium">{q.rfq_title}</span> },
            { key: "r", header: "Region", cell: (q) => <span className="code">{q.region_code}</span> },
            { key: "v", header: "Valid until", className: "whitespace-nowrap text-ink-2", cell: (q) => fmtDate(q.valid_until) },
            { key: "a", header: "Total", align: "right", className: "whitespace-nowrap font-semibold", cell: (q) => fmtMoney(q.total, true) },
            { key: "s", header: "Status", cell: (q) => <StatusTag tone={QUOTE_STATUS[q.status].tone}>{QUOTE_STATUS[q.status].label}</StatusTag> },
          ]} />
      </Panel>
    </>
  );
}
