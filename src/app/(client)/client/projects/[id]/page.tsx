import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CreditCard, FileText, Layers, ListChecks } from "lucide-react";
import { requireContext } from "@/lib/session";
import { getProject } from "@/modules/commercial/queries";
import { INVOICE_STATUS, PROJECT_STATUS } from "@/modules/commercial/schema";
import { fmtDate, fmtMoney } from "@/lib/format";
import { Alert } from "@/components/ui/primitives";
import { Card, ClientHeading, ClientTable, DocRowItem, Empty, Fact, Pill, toneToPill } from "@/components/client/parts";

export const metadata: Metadata = { title: "Project" };
export const dynamic = "force-dynamic";

export default async function ClientProject({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireContext();
  const d = await getProject(ctx.userId, id);
  if (!d || d.p.client_id !== ctx.client?.id) notFound();
  const p = d.p; const s = PROJECT_STATUS[p.status];

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/client/projects" className="font-medium text-steel hover:underline">Projects</Link></p>
      <ClientHeading title={p.title} description={`Project ${p.project_code}`} actions={<Pill tone={toneToPill(s.tone)} className="h-9 px-4 text-sm">{s.label}</Pill>} />
      <div className="space-y-6">
        {sp.created && <Alert tone="ok" title="Quotation accepted">Your project <strong>{p.project_code}</strong> has been created. Our regional team will schedule the work and keep this page up to date.</Alert>}

        <Card icon={<Layers size={24} strokeWidth={1.7} />} title="Project details">
          <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <Fact label="Project code"><span className="code text-[15px]">{p.project_code}</span></Fact>
            <Fact label="Location">{p.site_location}</Fact>
            <Fact label="Planned start">{p.start_date ? fmtDate(p.start_date) : "To be scheduled"}</Fact>
            <Fact label="Planned finish">{p.end_date ? fmtDate(p.end_date) : null}</Fact>
            <Fact label="Quotation">{p.quotation_id ? <Link href={`/client/quotations/${p.quotation_id}`} className="text-steel hover:underline">{p.quote_no}</Link> : null}</Fact>
            <Fact label="Request">{p.rfq_id ? <Link href={`/client/rfqs/${p.rfq_id}`} className="text-steel hover:underline">{p.rfq_no}</Link> : null}</Fact>
            <Fact label="Contract value">{fmtMoney(p.quote_total, true)} <span className="text-[13px] font-normal text-ink-3">incl. VAT</span></Fact>
            <Fact label="Completed on">{p.completed_on ? fmtDate(p.completed_on) : null}</Fact>
          </dl>
        </Card>

        <Card icon={<ListChecks size={24} strokeWidth={1.7} />} title="Services in scope" flush>
          <ClientTable rows={d.services} rowKey={(x) => String(x.line_no)} empty={{ title: "No services" }}
            columns={[
              { key: "c", header: "Code", cell: (x) => <span className="code text-ink">{x.service_code}</span> },
              { key: "n", header: "Service", cell: (x) => <span className="font-medium">{x.service_name}</span> },
              { key: "d", header: "Scope", className: "text-ink-2", cell: (x) => x.description },
            ]} />
        </Card>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <Card icon={<FileText size={24} strokeWidth={1.7} />} title="Reports & certificates" flush>
            {d.docs.filter((x) => x.released).length === 0 ? <Empty title="Nothing released yet">Reports and certificates appear here as soon as our QA team releases them.</Empty> : (
              <ul>{d.docs.filter((x) => x.released).map((x) => <DocRowItem key={x.id} doc={{ file_id: x.file_id, title: x.title, original_name: x.original_name, size_bytes: x.size_bytes, mime: x.mime, date: x.issued_on ?? x.released_at, sub: x.kind }} />)}</ul>
            )}
          </Card>
          <Card icon={<CreditCard size={24} strokeWidth={1.7} />} title="Invoices" flush>
            <ClientTable rows={d.invoices} rowKey={(i) => i.id} empty={{ title: "No invoices yet", message: "An invoice is issued after the work is completed and verified." }}
              columns={[
                { key: "n", header: "Invoice", cell: (i) => <Link href={`/client/invoices/${i.id}`} className="font-semibold text-ink hover:text-steel hover:underline">{i.invoice_no}</Link> },
                { key: "a", header: "Amount", align: "right", className: "whitespace-nowrap", cell: (i) => fmtMoney(i.total, true) },
                { key: "s", header: "Status", cell: (i) => <Pill tone={toneToPill(INVOICE_STATUS[i.status].tone)}>{INVOICE_STATUS[i.status].label}</Pill> },
              ]} />
          </Card>
        </div>
      </div>
    </>
  );
}
