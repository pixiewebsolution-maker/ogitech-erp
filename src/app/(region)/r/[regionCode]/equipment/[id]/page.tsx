import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { getAsset, transferTargets } from "@/modules/equipment/queries";
import { ASSET_STATUS, dueState } from "@/modules/equipment/schema";
import { addCertificate, cancelTransfer, closeMaintenance, deleteCertificate, openMaintenance, requestTransfer, setAssetStatus } from "@/modules/equipment/actions";
import { CertForm, MaintCloseForm, MaintOpenForm, TransferForm } from "@/modules/equipment/components/asset-forms";
import { qrSvg } from "@/modules/equipment/qr";
import { PlainAction } from "@/modules/commercial/components/quote-forms";
import { ConfirmButton } from "@/components/ui/form";
import { DataTable } from "@/components/ui/data-table";
import { Alert, LinkButton, PageHeader, Panel, StatusTag } from "@/components/ui/primitives";
import { fmtDate, fmtDateTime, fmtMoney } from "@/lib/format";

export const metadata: Metadata = { title: "Equipment item" };
export const dynamic = "force-dynamic";

const Item = ({ label, children }: { label: string; children?: React.ReactNode }) => (
  <div><dt className="label">{label}</dt><dd className="mt-0.5 text-sm text-ink">{children || <span className="text-ink-3">—</span>}</dd></div>
);
const TRANSFER_TONE = { requested: "watch", approved: "info", received: "ok", rejected: "reject", cancelled: "neutral" } as const;
const MAINT_KIND: Record<string, string> = { preventive: "Preventive", repair: "Repair", calibration: "Calibration", inspection: "Inspection" };

export default async function AssetPage({ params }: { params: Promise<{ regionCode: string; id: string }> }) {
  const { regionCode, id } = await params;
  const ctx = await requireContext();
  const d = await getAsset(ctx.userId, id);
  const region = await getRegion(ctx.userId, regionCode);
  // An item that has moved to another region is only reachable through its current region's URL.
  if (!d || !region || d.a.region_id !== region.id || !ctx.can("equipment.read", region.id)) notFound();
  const a = d.a; const st = ASSET_STATUS[a.status];
  const manage = ctx.can("equipment.manage", region.id);
  const maint = ctx.can("equipment.maintenance", region.id) || manage;
  const canTransfer = ctx.can("equipment.transfer.request", region.id);
  const openMaint = d.maintenance.find((m) => m.status === "open");
  const openTransfer = d.transfers.find((t) => t.status === "requested" || t.status === "approved");
  const [svg, regions] = await Promise.all([qrSvg(a.qr_token), canTransfer ? transferTargets(ctx.userId) : Promise.resolve([])]);
  const base = `/r/${region.code}/equipment`;
  const cal = dueState(a.calibration_due, d.warnCal); const insp = dueState(a.next_inspection_due, d.warnInsp);

  return (
    <>
      <p className="mb-2 text-sm"><Link href={base} className="font-medium text-steel underline">All equipment</Link></p>
      <PageHeader title={a.name} description={`${a.category_name} · ${a.type_name}`}
        actions={<>
          <span className="code text-lg">{a.asset_tag}</span><StatusTag tone={st.tone}>{st.label}</StatusTag>
          {manage && a.status !== "disposed" && <LinkButton href={`${base}/${a.id}/edit`}>Edit</LinkButton>}
        </>} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="space-y-6">
          {openTransfer && (
            <Alert tone="watch" title={openTransfer.status === "requested" ? "Transfer awaiting Head Office approval" : "Transfer approved — in transit"}>
              {openTransfer.from_region} → {openTransfer.to_region}{openTransfer.reason ? `. ${openTransfer.reason}` : ""}
            </Alert>
          )}

          <Panel title="Details">
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Item label="Region">{a.region_name}</Item>
              <Item label="City">{a.branch}</Item>
              <Item label="Custodian">{a.custodian}</Item>
              <Item label="Manufacturer">{a.manufacturer}</Item>
              <Item label="Model">{a.model}</Item>
              <Item label="Serial number">{a.serial_no}</Item>
              <Item label="Condition"><span className="capitalize">{a.condition}</span></Item>
              <Item label="Purchased">{a.purchase_date ? fmtDate(a.purchase_date) : null}</Item>
              <Item label="Supplier">{a.supplier}</Item>
              <Item label="Purchase cost">{a.purchase_cost ? fmtMoney(a.purchase_cost, true) : null}</Item>
              <Item label="Quantity">{a.tracking_mode === "quantity" ? a.quantity : "1 (serialised)"}</Item>
              <Item label="Registered">{fmtDate(a.created_at)}</Item>
            </dl>
            {a.notes && <p className="mt-4 whitespace-pre-line border-t border-line pt-3 text-sm text-ink-2">{a.notes}</p>}
          </Panel>

          <Panel title="Calibration and inspection" description={`Alerts start ${d.warnCal} days before calibration and ${d.warnInsp} days before inspection is due.`}>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Item label="Calibration">{a.requires_calibration
                ? <span className="flex flex-wrap items-center gap-2">{cal ? <StatusTag tone={cal.tone}>{cal.label}</StatusTag> : <StatusTag tone="reject">No certificate</StatusTag>}{a.calibration_due && <span>due {fmtDate(a.calibration_due)}</span>}</span>
                : "Not required for this type"}</Item>
              <Item label="Inspection">{a.requires_inspection
                ? <span className="flex flex-wrap items-center gap-2">{insp ? <StatusTag tone={insp.tone}>{insp.label}</StatusTag> : <StatusTag tone="reject">No certificate</StatusTag>}{a.next_inspection_due && <span>due {fmtDate(a.next_inspection_due)}</span>}</span>
                : "Not required for this type"}</Item>
            </dl>
            <div className="mt-4 -mx-5 border-t border-line">
              <DataTable rows={d.certs} rowKey={(c) => c.id} empty={{ title: "No certificates recorded" }}
                columns={[
                  { key: "k", header: "Type", className: "capitalize", cell: (c) => c.kind },
                  { key: "n", header: "Certificate", cell: (c) => (c.file_id
                    ? <a href={`/api/files/${c.file_id}`} target="_blank" rel="noreferrer" className="code text-steel underline">{c.cert_number ?? c.original_name ?? "Scan"}</a>
                    : <span className="code">{c.cert_number ?? "—"}</span>) },
                  { key: "i", header: "Issued", className: "whitespace-nowrap text-ink-2", cell: (c) => fmtDate(c.issued_on) },
                  { key: "e", header: "Expires", className: "whitespace-nowrap", cell: (c) => fmtDate(c.expires_on) },
                  { key: "b", header: "By", className: "text-ink-2", cell: (c) => c.issuer ?? "—" },
                  ...(maint ? [{ key: "a", header: "", align: "right" as const, cell: (c: typeof d.certs[number]) => (
                    <ConfirmButton variant="secondary" label="Remove" title="Remove this certificate?" message="Due dates are recalculated from the remaining certificates. The scan is deleted."
                      confirmLabel="Remove" action={deleteCertificate.bind(null, a.id, c.id)} />) }] : []),
                ]} />
            </div>
            {maint && a.status !== "disposed" && (
              <div className="mt-2 border-t border-line pt-5"><CertForm action={addCertificate.bind(null, a.id)} requiresCal={a.requires_calibration} requiresInsp={a.requires_inspection} /></div>
            )}
          </Panel>

          <Panel title="Maintenance and repair" description="Opening work takes the item out of service until it is closed." flush>
            <DataTable rows={d.maintenance} rowKey={(m) => m.id} empty={{ title: "No maintenance recorded" }}
              columns={[
                { key: "k", header: "Type", cell: (m) => MAINT_KIND[m.kind] ?? m.kind },
                { key: "d", header: "Work", cell: (m) => <>{m.description}{m.vendor && <span className="block text-[13px] text-ink-3">{m.vendor}</span>}</> },
                { key: "o", header: "Opened", className: "whitespace-nowrap text-ink-2", cell: (m) => fmtDate(m.opened_on) },
                { key: "c", header: "Closed", className: "whitespace-nowrap text-ink-2", cell: (m) => (m.closed_on ? fmtDate(m.closed_on) : "—") },
                { key: "$", header: "Cost", align: "right", className: "whitespace-nowrap", cell: (m) => (m.cost ? fmtMoney(m.cost, true) : "—") },
                { key: "s", header: "Status", cell: (m) => (m.status === "open" ? <StatusTag tone="restrict">Open</StatusTag> : <StatusTag tone="ok">Done</StatusTag>) },
              ]} />
            {maint && a.status !== "disposed" && (
              <div className="space-y-4 border-t border-line p-5">
                {openMaint ? (<><p className="text-sm text-ink-2">Close the open work when the item is back. Add the new certificate afterwards if it was calibrated or inspected.</p><MaintCloseForm action={closeMaintenance.bind(null, a.id, openMaint.id)} /></>)
                  : <MaintOpenForm action={openMaintenance.bind(null, a.id)} />}
              </div>
            )}
          </Panel>

          <Panel title="Project allocations" description="Equipment is allocated to a project from the project page." flush>
            <DataTable rows={d.reservations} rowKey={(r) => r.id} empty={{ title: "Never allocated to a project" }}
              columns={[
                { key: "p", header: "Project", cell: (r) => <Link href={`${`/r/${region.code}/projects`}/${r.project_id}`} className="code text-steel underline">{r.project_code}</Link> },
                { key: "t", header: "Title", className: "text-ink-2", cell: (r) => r.project_title },
                { key: "f", header: "From", className: "whitespace-nowrap", cell: (r) => fmtDate(r.from) },
                { key: "to", header: "To", className: "whitespace-nowrap", cell: (r) => fmtDate(r.to) },
                { key: "s", header: "", cell: (r) => (r.released_at ? <StatusTag tone="neutral">Released</StatusTag> : null) },
              ]} />
          </Panel>

          <Panel title="Status history" flush>
            <DataTable rows={d.history} rowKey={(h) => h.id} empty={{ title: "No changes yet" }}
              columns={[
                { key: "w", header: "When", className: "whitespace-nowrap text-ink-2", cell: (h) => fmtDateTime(h.at) },
                { key: "f", header: "Change", cell: (h) => <>{h.from_status ? `${ASSET_STATUS[h.from_status]?.label ?? h.from_status} → ` : ""}<span className="font-medium">{ASSET_STATUS[h.to_status]?.label ?? h.to_status}</span></> },
                { key: "b", header: "By", className: "text-ink-2", cell: (h) => h.by_name ?? "System" },
              ]} />
          </Panel>
        </div>

        <aside className="space-y-6">
          <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
            <div className="mx-auto aspect-square w-full max-w-[12rem] bg-white p-1" role="img" aria-label={`QR code for ${a.asset_tag}`} dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="code mt-2 text-center text-sm">{a.asset_tag}</p>
            <LinkButton className="mt-3 w-full" href={`${base}/labels?ids=${a.id}`}>Print label</LinkButton>
          </section>

          {(manage || canTransfer) && a.status !== "disposed" && (
            <Panel title="Actions">
              <div className="space-y-4">
                {manage && a.status === "available" && <ConfirmButton variant="secondary" label="Mark out of service" title="Take out of service?" message="It cannot be allocated to projects until you mark it available again." confirmLabel="Mark out of service" action={setAssetStatus.bind(null, a.id, "out_of_service")} />}
                {manage && a.status === "out_of_service" && <PlainAction action={setAssetStatus.bind(null, a.id, "available")} label="Mark available" pending="Saving…" />}
                {manage && ["available", "out_of_service"].includes(a.status) && <ConfirmButton label="Retire / dispose" title="Retire this item?" message="A disposed item stays in the history but leaves the active register. This cannot be undone." confirmLabel="Dispose" action={setAssetStatus.bind(null, a.id, "disposed")} />}
              </div>
            </Panel>
          )}
        </aside>
      </div>

      {canTransfer && a.status !== "disposed" && (
        <div className="mt-6">
          <Panel title="Inter-region transfer" description="Head Office approves, then the receiving region confirms. The item keeps its equipment ID and full history.">
            {openTransfer?.status === "requested" && (
              <div className="mb-4"><ConfirmButton variant="secondary" label="Cancel the request" title="Cancel this transfer request?" message="The item stays in this region." confirmLabel="Cancel request" action={cancelTransfer.bind(null, openTransfer.id)} /></div>
            )}
            {!openTransfer && <TransferForm action={requestTransfer.bind(null, a.id)} regions={regions.filter((r) => r.id !== region.id)} />}
            {openTransfer?.status === "approved" && <p className="text-sm text-ink-2">Waiting for {openTransfer.to_region} to confirm receipt.</p>}
            {d.transfers.length > 0 && (
              <div className="mt-4 -mx-5 border-t border-line">
                <DataTable rows={d.transfers} rowKey={(t) => t.id} empty={{ title: "" }}
                  columns={[
                    { key: "r", header: "Requested", className: "whitespace-nowrap text-ink-2", cell: (t) => fmtDate(t.requested_at) },
                    { key: "m", header: "Move", cell: (t) => `${t.from_region} → ${t.to_region}` },
                    { key: "n", header: "Note", className: "text-ink-2", cell: (t) => t.decision_note ?? t.reason ?? "—" },
                    { key: "s", header: "Status", cell: (t) => <StatusTag tone={TRANSFER_TONE[t.status as keyof typeof TRANSFER_TONE]}><span className="capitalize">{t.status}</span></StatusTag> },
                  ]} />
              </div>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
