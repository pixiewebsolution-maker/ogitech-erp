import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { assetFormOptions, listTransfers } from "@/modules/equipment/queries";
import { cancelTransfer, receiveTransfer } from "@/modules/equipment/actions";
import { ReceiveForm } from "@/modules/equipment/components/asset-forms";
import { ConfirmButton } from "@/components/ui/form";
import { DataTable } from "@/components/ui/data-table";
import { PageHeader, Panel, StatusTag } from "@/components/ui/primitives";
import { fmtDate } from "@/lib/format";

export const metadata: Metadata = { title: "Equipment transfers" };
export const dynamic = "force-dynamic";

const TONE = { requested: "watch", approved: "info", received: "ok", rejected: "reject", cancelled: "neutral" } as const;
const LABEL = { requested: "Awaiting Head Office", approved: "Approved, in transit", received: "Received", rejected: "Rejected", cancelled: "Cancelled" } as const;

export default async function RegionTransfers({ params }: { params: Promise<{ regionCode: string }> }) {
  const { regionCode } = await params;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !ctx.can("equipment.read", region.id)) notFound();
  const rows = await listTransfers(ctx.userId, { regionId: region.id });
  const canReceive = ctx.can("equipment.manage", region.id);
  const options = canReceive ? await assetFormOptions(ctx.userId, region.id) : null;
  const incoming = rows.filter((t) => t.status === "approved" && t.to_region_id === region.id);
  const base = `/r/${region.code}/equipment`;
  return (
    <>
      <p className="mb-2 text-sm"><Link href={base} className="font-medium text-steel underline">All equipment</Link></p>
      <PageHeader title="Equipment transfers" description={`Items moving into or out of ${region.name}. Head Office approves; the receiving region confirms arrival and the item joins its register with its ID and history intact.`} />
      <div className="space-y-6">
        {incoming.length > 0 && options && (
          <Panel title="Waiting to be received" description="Confirm only when the physical item has arrived.">
            <ul className="divide-y divide-line">
              {incoming.map((t) => (
                <li key={t.id} className="flex flex-wrap items-end justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <div><p className="code">{t.asset_tag}</p><p className="text-sm text-ink-2">{t.name} · from {t.from_code}</p></div>
                  <ReceiveForm action={receiveTransfer.bind(null, t.id)} branches={options.branches} />
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel title="All transfers" flush>
          <DataTable rows={rows} rowKey={(t) => t.id} empty={{ title: "No transfers", message: "Request one from an item’s page." }}
            columns={[
              { key: "a", header: "Item", cell: (t) => <><span className="code">{t.asset_tag}</span><span className="block text-[13px] text-ink-3">{t.name}</span></> },
              { key: "m", header: "Move", cell: (t) => <span className="code">{t.from_code} → {t.to_code}</span> },
              { key: "r", header: "Requested", className: "whitespace-nowrap text-ink-2", cell: (t) => fmtDate(t.requested_at) },
              { key: "n", header: "Note", className: "text-ink-2", cell: (t) => t.decision_note ?? t.reason ?? "—" },
              { key: "s", header: "Status", cell: (t) => <StatusTag tone={TONE[t.status as keyof typeof TONE]}>{LABEL[t.status as keyof typeof LABEL]}</StatusTag> },
              { key: "x", header: "", align: "right", cell: (t) => (t.from_region_id === region.id && ["requested", "approved"].includes(t.status) && ctx.can("equipment.transfer.request", region.id)
                ? <ConfirmButton variant="secondary" label="Cancel" title="Cancel this transfer?" message="The item stays in this region." confirmLabel="Cancel transfer" action={cancelTransfer.bind(null, t.id)} /> : null) },
            ]} />
        </Panel>
      </div>
    </>
  );
}
