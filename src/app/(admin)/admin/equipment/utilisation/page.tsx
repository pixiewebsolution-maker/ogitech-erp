import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { listRegions } from "@/lib/regions";
import { UtilisationReport } from "@/modules/equipment/components/utilisation-report";
import { buttonClass, PageHeader } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Equipment utilisation" };
export const dynamic = "force-dynamic";

export default async function AdminUtilisation({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; region?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireRole(["super_admin"]);
  const regions = await listRegions(ctx.userId);
  const sel = regions.find((r) => r.code === sp.region);
  const keep = new URLSearchParams(Object.entries({ from: sp.from, to: sp.to }).filter(([, v]) => v) as [string, string][]).toString();
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/admin/equipment" className="font-medium text-steel underline">Equipment</Link></p>
      <PageHeader title="Equipment utilisation" description="Days each item was allocated to a project. Compare regions to spot idle equipment that another region could use." />
      <nav aria-label="Region" className="mb-4 flex flex-wrap gap-2">
        <Link href={`/admin/equipment/utilisation${keep ? `?${keep}` : ""}`} className={buttonClass(!sel ? "primary" : "secondary")}>All regions</Link>
        {regions.map((r) => <Link key={r.id} href={`/admin/equipment/utilisation?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(keep)), region: r.code })}`} className={buttonClass(sel?.id === r.id ? "primary" : "secondary")}>{r.name}</Link>)}
      </nav>
      <UtilisationReport userId={ctx.userId} regionId={sel?.id} basePath={sel ? `/admin/equipment/utilisation?region=${sel.code}` : "/admin/equipment/utilisation"} sp={sp} showRegion={!sel}
        rowBase={(r) => `/r/${r.region_code}/equipment/${r.id}`} />
    </>
  );
}
