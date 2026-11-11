import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { listProjects } from "@/modules/commercial/queries";
import { PROJECT_STATUS } from "@/modules/commercial/schema";
import { fmtDate } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { PageHeader, Panel, StatusTag } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Projects" };
export const dynamic = "force-dynamic";

export default async function RegionProjects({ params }: { params: Promise<{ regionCode: string }> }) {
  const { regionCode } = await params;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !ctx.can("project.read", region.id)) notFound();
  const { rows } = await listProjects(ctx.userId, { regionId: region.id, limit: 100 });
  return (
    <>
      <PageHeader title="Projects" description={`${region.name}. Created automatically when a client accepts a quotation; the project code is the code of its main service.`} />
      <Panel flush>
        <DataTable rows={rows} rowKey={(p) => p.id} empty={{ title: "No projects yet", message: "They appear when a client accepts one of this region's quotations." }}
          columns={[
            { key: "c", header: "Project code", cell: (p) => <Link href={`/r/${region.code}/projects/${p.id}`} className="code text-steel underline">{p.project_code}</Link> },
            { key: "t", header: "Title", cell: (p) => <span className="font-medium">{p.title}</span> },
            { key: "cl", header: "Client", className: "text-ink-2", cell: (p) => p.client_name },
            { key: "s", header: "Service", className: "text-ink-2", cell: (p) => p.service_name },
            { key: "d", header: "Start", className: "whitespace-nowrap text-ink-2", cell: (p) => (p.start_date ? fmtDate(p.start_date) : "—") },
            { key: "st", header: "Status", cell: (p) => <StatusTag tone={PROJECT_STATUS[p.status].tone}>{PROJECT_STATUS[p.status].label}</StatusTag> },
          ]} />
      </Panel>
    </>
  );
}
