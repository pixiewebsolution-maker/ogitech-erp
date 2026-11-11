import type { Metadata } from "next";
import Link from "next/link";
import { History } from "lucide-react";
import { requireContext } from "@/lib/session";
import { listProjects } from "@/modules/commercial/queries";
import { fmtDate } from "@/lib/format";
import { Card, ClientHeading, ClientTable } from "@/components/client/parts";

export const metadata: Metadata = { title: "Service History" };
export const dynamic = "force-dynamic";

export default async function ClientHistory() {
  const ctx = await requireContext();
  const { rows } = await listProjects(ctx.userId, { clientId: ctx.client!.id, status: "completed", limit: 200 });
  return (
    <>
      <ClientHeading title="Service History" description="Everything we have completed for you, with the date and the project code." />
      <Card icon={<History size={24} strokeWidth={1.7} />} title="Completed services" flush>
        <ClientTable rows={rows} rowKey={(p) => p.id} empty={{ title: "Nothing completed yet", message: "Completed projects stay here as a permanent record of your inspections, tests and calibrations." }}
          columns={[
            { key: "d", header: "Completed", className: "whitespace-nowrap text-ink-2", cell: (p) => fmtDate(p.end_date ?? p.created_at) },
            { key: "c", header: "Project No.", className: "whitespace-nowrap", cell: (p) => <Link href={`/client/projects/${p.id}`} className="font-semibold text-ink hover:text-steel hover:underline">{p.project_code}</Link> },
            { key: "t", header: "Project Title", cell: (p) => <span className="font-medium">{p.title}</span> },
            { key: "s", header: "Service", className: "text-ink-2", cell: (p) => p.service_name },
            { key: "l", header: "Location", className: "text-ink-2", cell: (p) => p.site_location ?? "—" },
          ]} />
      </Card>
    </>
  );
}
