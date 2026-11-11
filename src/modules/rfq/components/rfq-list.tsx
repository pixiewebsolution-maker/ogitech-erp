import Link from "next/link";
import { DataTable } from "@/components/ui/data-table";
import { Button, buttonClass, Input, Panel, Select, StatusTag } from "@/components/ui/primitives";
import { fmtDate, fmtNumber } from "@/lib/format";
import { listRfqs, PAGE } from "../queries";
import { RFQ_STATUS, RFQ_STATUSES, type RfqStatus } from "../schema";

/** Filter bar + table + pagination, shared by the client portal and Head Office. */
export async function RfqList({ userId, basePath, rowBase, filters, clientId, showClient }: {
  userId: string; basePath: string; rowBase: string; clientId?: string; showClient?: boolean;
  filters: { q?: string; status?: string; page?: string };
}) {
  const { rows, total, page } = await listRfqs(userId, { q: filters.q, status: filters.status, page: Number(filters.page) || 1, clientId });
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const link = (p: number) => {
    const sp = new URLSearchParams(Object.entries(filters).filter(([k, v]) => v && k !== "page") as [string, string][]);
    sp.set("page", String(p));
    return `${basePath}?${sp}`;
  };
  return (
    <>
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3 rounded-panel border border-line bg-surface p-4 shadow-panel">
        <label className="min-w-[14rem] flex-1"><span className="label">Search</span>
          <Input name="q" defaultValue={filters.q ?? ""} placeholder={showClient ? "RFQ number, title or client" : "RFQ number or title"} className="mt-1" /></label>
        <label className="w-52"><span className="label">Status</span>
          <Select name="status" defaultValue={filters.status ?? ""} className="mt-1">
            <option value="">All statuses</option>
            <option value="open">Open (in progress)</option>
            {RFQ_STATUSES.map((s) => <option key={s} value={s}>{RFQ_STATUS[s].label}</option>)}
          </Select></label>
        <Button type="submit" variant="primary">Apply</Button>
        <Link href={basePath} className={buttonClass("ghost")}>Clear</Link>
      </form>
      <Panel flush>
        <DataTable
          rows={rows}
          rowKey={(r) => r.id}
          empty={{ title: "No RFQs found", message: filters.q || filters.status ? "Change the filters to see more." : undefined }}
          columns={[
            { key: "no", header: "RFQ no.", cell: (r) => <Link href={`${rowBase}/${r.id}`} className="code text-steel underline">{r.rfq_no}</Link> },
            ...(showClient ? [{ key: "c", header: "Client", cell: (r: typeof rows[number]) => r.client_name }] : []),
            { key: "t", header: "Title", cell: (r) => <span className="font-medium">{r.title}</span> },
            { key: "s", header: "Services", cell: (r) => (
              <span className="code text-[13px] text-ink-2">{r.services.slice(0, 2).join(", ")}{r.services.length > 2 ? ` +${r.services.length - 2}` : ""}</span>) },
            ...(showClient ? [{ key: "r", header: "Region", cell: (r: typeof rows[number]) => (r.region_code ? <span className="code">{r.region_code}</span> : <span className="text-ink-3">Unassigned</span>) }] : []),
            { key: "d", header: "Submitted", className: "whitespace-nowrap text-ink-2", cell: (r) => fmtDate(r.submitted_at) },
            { key: "st", header: "Status", cell: (r) => <StatusTag tone={RFQ_STATUS[r.status as RfqStatus].tone}>{RFQ_STATUS[r.status as RfqStatus].label}</StatusTag> },
          ]}
        />
      </Panel>
      <div className="mt-4 flex items-center justify-between text-sm text-ink-2">
        <span>{fmtNumber(total)} RFQ{total === 1 ? "" : "s"} · page {page} of {pages}</span>
        <div className="flex gap-2">
          {page > 1 && <Link className={buttonClass("secondary")} href={link(page - 1)}>Previous</Link>}
          {page < pages && <Link className={buttonClass("secondary")} href={link(page + 1)}>Next</Link>}
        </div>
      </div>
    </>
  );
}
