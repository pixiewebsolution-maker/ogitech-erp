import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { withUser } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { buttonClass, PageHeader, Panel, StatusTag } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Audit log" };
export const dynamic = "force-dynamic";

const PAGE = 50;
type Row = { id: string; at: Date; actor: string | null; action: string; table_name: string | null; record_id: string | null; region_code: string | null };

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const ctx = await requireRole(["super_admin"]);
  const page = Math.max(1, Number((await searchParams).page) || 1);

  const rows = await withUser(ctx.userId, (tx) => tx.rows<Row>(`
    select a.id::text, a.at, p.full_name as actor, a.action, a.table_name, a.record_id, rg.code as region_code
      from audit_logs a
      left join profiles p on p.user_id = a.actor_user_id
      left join regions rg on rg.id = a.region_id
     order by a.id desc limit $1 offset $2`, [PAGE + 1, (page - 1) * PAGE]));
  const hasNext = rows.length > PAGE;
  const shown = rows.slice(0, PAGE);

  return (
    <>
      <PageHeader title="Audit log" description="Append-only record of every change and sign-in. Entries cannot be edited or deleted." />
      <Panel flush>
        <DataTable
          rows={shown}
          rowKey={(r) => r.id}
          empty={{ title: "No audit entries yet" }}
          columns={[
            { key: "at", header: "When", cell: (r) => <span className="whitespace-nowrap text-ink-2">{fmtDateTime(r.at)}</span> },
            { key: "actor", header: "By", cell: (r) => r.actor ?? <span className="text-ink-3">System</span> },
            { key: "action", header: "Action", cell: (r) => <StatusTag tone={r.action === "DELETE" ? "restrict" : "neutral"}>{r.action}</StatusTag> },
            { key: "table", header: "Table", cell: (r) => r.table_name ?? "—" },
            { key: "record", header: "Record", cell: (r) => <span className="code text-xs text-ink-2">{r.record_id ? r.record_id.slice(0, 8) : "—"}</span> },
            { key: "region", header: "Region", cell: (r) => (r.region_code ? <span className="code">{r.region_code}</span> : <span className="text-ink-3">Company</span>) },
          ]}
        />
      </Panel>
      <div className="mt-4 flex items-center justify-between text-sm text-ink-2">
        <span>Page {page}</span>
        <div className="flex gap-2">
          {page > 1 && <Link className={buttonClass("secondary")} href={`/admin/audit?page=${page - 1}`}>Newer</Link>}
          {hasNext && <Link className={buttonClass("secondary")} href={`/admin/audit?page=${page + 1}`}>Older</Link>}
        </div>
      </div>
    </>
  );
}
