import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { listReports } from "@/modules/checklists/queries";
import { REPORT_STATUS } from "@/modules/checklists/schema";
import { DataTable } from "@/components/ui/data-table";
import { buttonClass, PageHeader, Panel, StatusTag } from "@/components/ui/primitives";
import { fmtDate } from "@/lib/format";

export const metadata: Metadata = { title: "Reports" };
export const dynamic = "force-dynamic";

export default async function RegionReports({ params, searchParams }: { params: Promise<{ regionCode: string }>; searchParams: Promise<{ status?: string }> }) {
  const { regionCode } = await params;
  const { status = "" } = await searchParams;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !ctx.can("report.read", region.id)) notFound();
  const rows = await listReports(ctx.userId, { regionId: region.id, status: status || undefined });
  const base = `/r/${region.code}/reports`;
  return (
    <>
      <PageHeader title="Reports" description={`${region.name}. Service reports prepared from completed tasks. QA/QC approves or returns them; a manager releases approved reports to the client.`} />
      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-2">
        {[["", "All"], ["submitted", "With QA/QC"], ["rejected", "Returned"], ["approved", "Approved"], ["draft", "Drafts"]].map(([v, l]) => <Link key={v} href={v ? `${base}?status=${v}` : base} className={buttonClass(status === v ? "primary" : "secondary")}>{l}</Link>)}
      </nav>
      <Panel flush>
        <DataTable rows={rows} rowKey={(r) => r.id} empty={{ title: "No reports", message: "A report is started by the technician once a task is completed." }}
          columns={[
            { key: "n", header: "Report", cell: (r) => <Link href={`/reports/${r.id}`} className="code text-steel underline">{r.report_no}</Link> },
            { key: "t", header: "Title", cell: (r) => <span className="font-medium">{r.title}</span> },
            { key: "p", header: "Project", cell: (r) => <Link href={`/r/${region.code}/projects/${r.project_id}`} className="code text-ink-2 underline">{r.project_code}</Link> },
            { key: "a", header: "By", className: "text-ink-2", cell: (r) => r.assignee },
            { key: "f", header: "Failed items", align: "right", cell: (r) => (r.failed === null ? "—" : r.failed > 0 ? <span className="font-semibold text-reject">{r.failed}</span> : "0") },
            { key: "d", header: "Submitted", className: "whitespace-nowrap text-ink-2", cell: (r) => (r.submitted_at ? fmtDate(r.submitted_at) : "—") },
            { key: "s", header: "Status", cell: (r) => <span className="flex flex-col items-start gap-1"><StatusTag tone={REPORT_STATUS[r.status].tone}>{REPORT_STATUS[r.status].label}</StatusTag>{r.released && <span className="text-[13px] text-ink-3">Released to client</span>}</span> },
          ]} />
      </Panel>
    </>
  );
}
