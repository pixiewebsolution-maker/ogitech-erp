import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { listProjects } from "@/modules/commercial/queries";
import { PROJECT_STATUS } from "@/modules/commercial/schema";
import { fmtDate } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { buttonClass, PageHeader, Panel, StatusTag } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Projects" };
export const dynamic = "force-dynamic";

export default async function AdminProjects({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "" } = await searchParams;
  const ctx = await requireRole(["super_admin"]);
  const { rows } = await listProjects(ctx.userId, { status: status || undefined, limit: 200 });
  return (
    <>
      <PageHeader title="Projects" description="Every project across the five regions. Open one to manage it in its region workspace." />
      <nav aria-label="Filter" className="mb-4 flex gap-2">
        {[["", "All"], ["active", "Active"], ["completed", "Completed"]].map(([v, l]) => <Link key={v} href={v ? `/admin/projects?status=${v}` : "/admin/projects"} className={buttonClass(status === v ? "primary" : "secondary")}>{l}</Link>)}
      </nav>
      <Panel flush>
        <DataTable rows={rows} rowKey={(p) => p.id} empty={{ title: "No projects yet", message: "They are created when a client accepts a quotation." }}
          columns={[
            { key: "c", header: "Project code", cell: (p) => <Link href={`/r/${p.region_code}/projects/${p.id}`} className="code text-steel underline">{p.project_code}</Link> },
            { key: "t", header: "Title", cell: (p) => <span className="font-medium">{p.title}</span> },
            { key: "cl", header: "Client", className: "text-ink-2", cell: (p) => p.client_name },
            { key: "r", header: "Region", cell: (p) => <span className="code">{p.region_code}</span> },
            { key: "d", header: "Start", className: "whitespace-nowrap text-ink-2", cell: (p) => (p.start_date ? fmtDate(p.start_date) : "—") },
            { key: "st", header: "Status", cell: (p) => <StatusTag tone={PROJECT_STATUS[p.status].tone}>{PROJECT_STATUS[p.status].label}</StatusTag> },
          ]} />
      </Panel>
    </>
  );
}
