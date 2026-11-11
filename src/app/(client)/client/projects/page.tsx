import type { Metadata } from "next";
import Link from "next/link";
import { Layers } from "lucide-react";
import { requireContext } from "@/lib/session";
import { listProjects } from "@/modules/commercial/queries";
import { PROJECT_STATUS } from "@/modules/commercial/schema";
import { fmtDate } from "@/lib/format";
import { Card, Chips, ClientHeading, ClientTable, Pill, toneToPill } from "@/components/client/parts";

export const metadata: Metadata = { title: "Projects" };
export const dynamic = "force-dynamic";

export default async function ClientProjects({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "" } = await searchParams;
  const ctx = await requireContext();
  const { rows } = await listProjects(ctx.userId, { clientId: ctx.client!.id, status: status || undefined, limit: 100 });
  return (
    <>
      <ClientHeading title="Projects" description="Work in progress and completed for your company. Each project carries the code of its main service." />
      <Chips base="/client/projects" current={status} items={[{ value: "", label: "All" }, { value: "active", label: "Active" }, { value: "completed", label: "Completed" }]} />
      <Card icon={<Layers size={24} strokeWidth={1.7} />} title="Your projects" flush>
        <ClientTable rows={rows} rowKey={(p) => p.id} empty={{ title: "No projects match", message: "A project is created automatically when you accept a quotation." }}
          columns={[
            { key: "c", header: "Project No.", className: "whitespace-nowrap", cell: (p) => <Link href={`/client/projects/${p.id}`} className="font-semibold text-ink hover:text-steel hover:underline">{p.project_code}</Link> },
            { key: "t", header: "Project Title", cell: (p) => <span className="font-medium">{p.title}</span> },
            { key: "s", header: "Service", className: "text-ink-2", cell: (p) => p.service_name },
            { key: "l", header: "Location", className: "text-ink-2", cell: (p) => p.site_location ?? "—" },
            { key: "d", header: "Starts", className: "whitespace-nowrap text-ink-2", cell: (p) => (p.start_date ? fmtDate(p.start_date) : "To be scheduled") },
            { key: "st", header: "Status", cell: (p) => <Pill tone={toneToPill(PROJECT_STATUS[p.status].tone)}>{PROJECT_STATUS[p.status].label}</Pill> },
          ]} />
      </Card>
    </>
  );
}
