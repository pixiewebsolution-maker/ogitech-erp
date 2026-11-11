import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { getProject } from "@/modules/commercial/queries";
import { INVOICE_STATUS, PROJECT_NEXT, PROJECT_STATUS } from "@/modules/commercial/schema";
import { deleteProjectDocument, requestInvoice, setDocumentReleased, updateProject, uploadProjectDocument } from "@/modules/commercial/actions";
import { ProjectUpdateForm, UploadDocForm } from "@/modules/commercial/components/project-forms";
import { PlainAction } from "@/modules/commercial/components/quote-forms";
import { ProjectCrew } from "@/modules/crews/components/project-crew";
import { projectAllocations } from "@/modules/equipment/queries";
import { allocateAsset, releaseAllocation } from "@/modules/equipment/actions";
import { AllocateForm } from "@/modules/equipment/components/asset-forms";
import { ConfirmButton } from "@/components/ui/form";
import { DataTable } from "@/components/ui/data-table";
import { Alert, PageHeader, Panel, StatusTag } from "@/components/ui/primitives";
import { fmtBytes, fmtDate, fmtMoney } from "@/lib/format";

export const metadata: Metadata = { title: "Project" };
export const dynamic = "force-dynamic";

const Item = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><dt className="label">{label}</dt><dd className="mt-0.5 text-sm text-ink">{children || <span className="text-ink-3">—</span>}</dd></div>
);

export default async function RegionProject({ params }: { params: Promise<{ regionCode: string; id: string }> }) {
  const { regionCode, id } = await params;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  const d = await getProject(ctx.userId, id);
  if (!region || !d || d.p.region_id !== region.id) notFound();
  const p = d.p; const st = PROJECT_STATUS[p.status];
  const canManage = ctx.can("project.manage", region.id);
  const canRelease = canManage || ctx.can("report.approve", region.id);
  const canInvoice = ctx.can("invoice_request.create", region.id);
  const completed = ["work_completed", "completed"].includes(p.status);
  const canCrew = ctx.can("crew.manage", region.id);
  const alloc = await projectAllocations(ctx.userId, p.id);

  return (
    <>
      <p className="mb-2 text-sm"><Link href={`/r/${region.code}/projects`} className="font-medium text-steel underline">All projects</Link></p>
      <PageHeader title={p.title} description={`${p.client_name} · ${p.service_name}`} actions={<><span className="code text-lg">{p.project_code}</span><StatusTag tone={st.tone}>{st.label}</StatusTag></>} />
      <div className="space-y-6">
        <Panel title="Project details">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Item label="Location">{p.site_location}</Item>
            <Item label="Planned start">{p.start_date ? fmtDate(p.start_date) : null}</Item>
            <Item label="Planned finish">{p.end_date ? fmtDate(p.end_date) : null}</Item>
            <Item label="Completed">{p.completed_on ? fmtDate(p.completed_on) : null}</Item>
            <Item label="Quotation">{p.quote_no}</Item>
            <Item label="Contract value">{p.quote_total ? fmtMoney(p.quote_total, true) : null}</Item>
            <Item label="RFQ">{p.rfq_no}</Item>
            <Item label="Invoice requested">{p.invoice_requested_at ? fmtDate(p.invoice_requested_at) : null}</Item>
          </dl>
          <p className="mt-4 text-sm text-ink-3">{d.services.map((s) => `${s.service_code} ${s.service_name}`).join(" · ")}</p>
        </Panel>

        {canManage && PROJECT_NEXT[p.status] && (PROJECT_NEXT[p.status].length > 0 || p.status !== "completed") && (
          <Panel title="Status and schedule"><ProjectUpdateForm action={updateProject.bind(null, p.id)} status={p.status} next={PROJECT_NEXT[p.status]} startDate={p.start_date} endDate={p.end_date} /></Panel>
        )}

        <ProjectCrew userId={ctx.userId} regionId={region.id} canManage={canCrew} canOverride={ctx.can("crew.override", region.id)} project={p} services={d.services} />

        {ctx.can("equipment.read", region.id) && (
          <Panel title="Equipment" description="Equipment from this region’s register allocated to the project. An item cannot be double-booked and must have valid calibration and inspection for the whole period." flush>
            <DataTable rows={alloc.rows} rowKey={(r) => r.id} empty={{ title: "No equipment allocated yet" }}
              columns={[
                { key: "t", header: "Equipment ID", cell: (r) => <Link href={`/r/${region.code}/equipment/${r.asset_id}`} className="code text-steel underline">{r.asset_tag}</Link> },
                { key: "n", header: "Equipment", cell: (r) => <>{r.name}<span className="block text-[13px] text-ink-3">{r.type_name}</span></> },
                { key: "f", header: "From", className: "whitespace-nowrap", cell: (r) => fmtDate(r.from) },
                { key: "to", header: "To", className: "whitespace-nowrap", cell: (r) => fmtDate(r.to) },
                { key: "s", header: "", align: "right", cell: (r) => (r.released_at ? <StatusTag tone="neutral">Released</StatusTag>
                  : canCrew ? <ConfirmButton variant="secondary" label="Release" title="Release this equipment?" message="It becomes available for other projects straight away." confirmLabel="Release" action={releaseAllocation.bind(null, p.id, r.id)} /> : null) },
              ]} />
            {canCrew && !["completed", "cancelled"].includes(p.status) && (
              <div className="border-t border-line p-5"><AllocateForm action={allocateAsset.bind(null, p.id)} assets={alloc.available} /></div>
            )}
          </Panel>
        )}

        <Panel title="Reports and certificates" description="Upload deliverables, then release them. Only released documents are visible to the client." flush>
          <DataTable rows={d.docs} rowKey={(x) => x.id} empty={{ title: "No documents yet" }}
            columns={[
              { key: "t", header: "Document", cell: (x) => <a href={`/api/files/${x.file_id}`} target="_blank" rel="noreferrer" className="font-semibold text-steel underline">{x.title}</a> },
              { key: "k", header: "Type", className: "capitalize text-ink-2", cell: (x) => x.kind },
              { key: "s", header: "Size", className: "text-ink-2", cell: (x) => fmtBytes(x.size_bytes) },
              { key: "r", header: "Client access", cell: (x) => (x.released ? <StatusTag tone="ok">Released</StatusTag> : <StatusTag tone="neutral">Not released</StatusTag>) },
              ...(canRelease ? [{ key: "a", header: "", align: "right" as const, cell: (x: typeof d.docs[number]) => (
                <span className="inline-flex gap-2">
                  <ConfirmButton variant="secondary" label={x.released ? "Withdraw" : "Release"} title={x.released ? "Withdraw from the client?" : "Release to the client?"}
                    message={x.released ? "The client will no longer see this document." : "The client can see and download this document and is notified."}
                    confirmLabel={x.released ? "Withdraw" : "Release"} action={setDocumentReleased.bind(null, p.id, x.id, !x.released)} />
                  <ConfirmButton variant="secondary" label="Delete" title="Delete this document?" message="The file is permanently deleted." confirmLabel="Delete" action={deleteProjectDocument.bind(null, p.id, x.id)} />
                </span>) }] : []),
            ]} />
          {canRelease && <div className="border-t border-line p-5"><UploadDocForm action={uploadProjectDocument.bind(null, p.id)} /></div>}
        </Panel>

        <Panel title="Invoicing" description="Only Head Office Accounts issue invoices. You verify completion and request it.">
          {completed && !p.invoice_requested_at && canInvoice && (
            <div className="mb-4"><PlainAction action={requestInvoice.bind(null, p.id)} label="Request invoice from Head Office" hint="Confirms the work is complete and verified. Accounts will prepare the invoice." pending="Sending…" /></div>
          )}
          {!completed && <Alert tone="info">Set the project to “Work completed” once the work is finished and verified; then you can request the invoice.</Alert>}
          {p.invoice_requested_at && d.invoices.length === 0 && <Alert tone="watch">Invoice requested on {fmtDate(p.invoice_requested_at)}. Waiting for Head Office Accounts.</Alert>}
          {d.invoices.length > 0 && (
            <DataTable rows={d.invoices} rowKey={(i) => i.id} empty={{ title: "" }}
              columns={[
                { key: "n", header: "Invoice", cell: (i) => <span className="code">{i.invoice_no}</span> },
                { key: "t", header: "Amount", align: "right", cell: (i) => fmtMoney(i.total, true) },
                { key: "p", header: "Paid", align: "right", cell: (i) => fmtMoney(i.paid_amount, true) },
                { key: "d", header: "Due", cell: (i) => (i.due_date ? fmtDate(i.due_date) : "—") },
                { key: "s", header: "Status", cell: (i) => <StatusTag tone={INVOICE_STATUS[i.status].tone}>{INVOICE_STATUS[i.status].label}</StatusTag> },
              ]} />
          )}
        </Panel>
      </div>
    </>
  );
}
