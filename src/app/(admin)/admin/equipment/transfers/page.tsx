import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { listTransfers } from "@/modules/equipment/queries";
import { approveTransfer, rejectTransfer } from "@/modules/equipment/actions";
import { ReasonForm } from "@/modules/equipment/components/asset-forms";
import { PlainAction } from "@/modules/commercial/components/quote-forms";
import { DataTable } from "@/components/ui/data-table";
import { PageHeader, Panel, StatusTag } from "@/components/ui/primitives";
import { fmtDate } from "@/lib/format";

export const metadata: Metadata = { title: "Equipment transfers" };
export const dynamic = "force-dynamic";

const TONE = { requested: "watch", approved: "info", received: "ok", rejected: "reject", cancelled: "neutral" } as const;
const LABEL = { requested: "Awaiting approval", approved: "Approved, in transit", received: "Received", rejected: "Rejected", cancelled: "Cancelled" } as const;

export default async function AdminTransfers() {
  const ctx = await requireRole(["super_admin"]);
  const rows = await listTransfers(ctx.userId, {});
  const pending = rows.filter((t) => t.status === "requested");
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/admin/equipment" className="font-medium text-steel underline">Equipment</Link></p>
      <PageHeader title="Equipment transfers" description="Regions request a move; Head Office approves or rejects it, and the receiving region confirms arrival. Region ownership changes only at receipt." />
      <div className="space-y-6">
        <Panel title={`Awaiting approval (${pending.length})`}>
          {pending.length === 0 ? <p className="text-sm text-ink-2">No transfer is waiting for approval.</p> : (
            <ul className="divide-y divide-line">
              {pending.map((t) => (
                <li key={t.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p><Link href={`/r/${t.from_code}/equipment/${t.asset_id}`} className="code text-steel underline">{t.asset_tag}</Link> <span className="font-medium">{t.name}</span></p>
                    <p className="text-sm text-ink-2"><span className="code">{t.from_code} → {t.to_code}</span> · requested {fmtDate(t.requested_at)}</p>
                  </div>
                  {t.reason && <p className="text-sm text-ink-2">Reason: {t.reason}</p>}
                  <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                    <PlainAction action={approveTransfer.bind(null, t.id)} label="Approve" pending="Approving…" />
                    <ReasonForm action={rejectTransfer.bind(null, t.id)} label="Or reject, with a reason" />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="All transfers" flush>
          <DataTable rows={rows} rowKey={(t) => t.id} empty={{ title: "No transfers yet" }}
            columns={[
              { key: "a", header: "Item", cell: (t) => <><span className="code">{t.asset_tag}</span><span className="block text-[13px] text-ink-3">{t.name}</span></> },
              { key: "m", header: "Move", cell: (t) => <span className="code">{t.from_code} → {t.to_code}</span> },
              { key: "r", header: "Requested", className: "whitespace-nowrap text-ink-2", cell: (t) => fmtDate(t.requested_at) },
              { key: "n", header: "Note", className: "text-ink-2", cell: (t) => t.decision_note ?? t.reason ?? "—" },
              { key: "s", header: "Status", cell: (t) => <StatusTag tone={TONE[t.status as keyof typeof TONE]}>{LABEL[t.status as keyof typeof LABEL]}</StatusTag> },
            ]} />
        </Panel>
      </div>
    </>
  );
}
