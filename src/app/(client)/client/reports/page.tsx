import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { requireContext } from "@/lib/session";
import { listDocuments } from "@/modules/commercial/queries";
import { listReports } from "@/modules/checklists/queries";
import { fmtDate } from "@/lib/format";
import { Card, Chips, ClientHeading, DocRowItem, Empty } from "@/components/client/parts";

export const metadata: Metadata = { title: "Reports & Certificates" };
export const dynamic = "force-dynamic";

export default async function ClientReports({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "" } = await searchParams;
  const ctx = await requireContext();
  const docs = await listDocuments(ctx.userId, { clientId: ctx.client!.id, kind: status || undefined });
  const reports = status ? [] : await listReports(ctx.userId, { clientId: ctx.client!.id });
  return (
    <>
      <ClientHeading title="Reports & Certificates" description="Inspection reports, test certificates and other documents released to you, with the project they belong to." />
      <Chips base="/client/reports" current={status} items={[{ value: "", label: "All" }, { value: "report", label: "Reports" }, { value: "certificate", label: "Certificates" }, { value: "other", label: "Other" }]} />
      {reports.length > 0 && (
        <div className="mb-6">
          <Card icon={<FileText size={24} strokeWidth={1.7} />} title="Service reports" flush>
            <ul>
              {reports.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3 last:border-0">
                  <div className="min-w-0"><Link href={`/reports/${r.id}`} className="font-semibold text-steel hover:underline">{r.title}</Link><p className="text-[13px] text-ink-3">{r.report_no} · {r.project_code}</p></div>
                  <p className="text-[13px] text-ink-3">{r.submitted_at ? fmtDate(r.submitted_at) : ""}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
      <Card icon={<FileText size={24} strokeWidth={1.7} />} title="Documents" flush>
        {docs.length === 0 ? <Empty title="No documents yet">Documents appear here once our QA team releases them. You will also get a notification.</Empty> : (
          <ul>
            {docs.map((d) => (
              <DocRowItem key={d.id} doc={{ file_id: d.file_id, title: d.title, original_name: d.original_name, size_bytes: d.size_bytes, mime: d.mime, date: d.issued_on ?? d.released_at, sub: d.project_code }} />
            ))}
          </ul>
        )}
      </Card>
      {docs.length > 0 && <p className="mt-4 text-sm text-ink-3">Each document belongs to a project: <Link href="/client/projects" className="font-medium text-steel hover:underline">see your projects</Link>.</p>}
    </>
  );
}
