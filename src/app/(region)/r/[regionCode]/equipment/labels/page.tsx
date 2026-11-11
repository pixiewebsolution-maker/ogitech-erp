import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { categories, listAssets } from "@/modules/equipment/queries";
import { qrSvg } from "@/modules/equipment/qr";
import { PrintButton } from "@/modules/equipment/components/print-button";
import { Button, buttonClass, Input, PageHeader, Select } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "QR labels" };
export const dynamic = "force-dynamic";

/** A4 sheet of labels. Chosen with ?ids= (from an item) or by category; Ctrl+P prints only the sheet. */
export default async function Labels({ params, searchParams }: { params: Promise<{ regionCode: string }>; searchParams: Promise<{ ids?: string; category?: string; q?: string }> }) {
  const { regionCode } = await params;
  const sp = await searchParams;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !ctx.can("equipment.read", region.id)) notFound();
  const ids = (sp.ids ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 60);
  const [{ rows }, cats] = await Promise.all([
    listAssets(ctx.userId, { regionId: region.id, ids: ids.length ? ids : undefined, category: sp.category, q: sp.q, limit: 60, status: "active" }),
    categories(ctx.userId),
  ]);
  const labels = await Promise.all(rows.map(async (r) => ({ r, svg: await qrSvg(r.qr_token) })));
  const base = `/r/${region.code}/equipment`;
  return (
    <>
      <div className="print:hidden">
        <p className="mb-2 text-sm"><Link href={base} className="font-medium text-steel underline">All equipment</Link></p>
        <PageHeader title="QR labels" description="Print on A4 label stock or plain paper and cut. Each label points to the item; scanning needs a sign-in, so a lost label reveals nothing."
          actions={<PrintButton />} />
        <form method="get" className="mb-6 flex flex-wrap items-end gap-3 rounded-panel border border-line bg-surface p-4 shadow-panel">
          <label className="w-56"><span className="label">Category</span>
            <Select name="category" defaultValue={sp.category ?? ""} className="mt-1"><option value="">All categories</option>{cats.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Select></label>
          <label className="min-w-[14rem] flex-1"><span className="label">Search</span><Input name="q" defaultValue={sp.q ?? ""} placeholder="Equipment ID or name" className="mt-1" /></label>
          <Button type="submit" variant="primary">Show</Button>
          <Link href={`${base}/labels`} className={buttonClass("ghost")}>Clear</Link>
        </form>
        <p className="mb-3 text-sm text-ink-2">{labels.length} {labels.length === 1 ? "label" : "labels"}{labels.length === 60 ? " (first 60 shown; filter to print more)" : ""}</p>
      </div>
      <ul className="label-sheet grid gap-3 sm:grid-cols-2 xl:grid-cols-3 print:grid-cols-3 print:gap-2">
        {labels.map(({ r, svg }) => (
          <li key={r.id} className="flex break-inside-avoid items-center gap-3 rounded-[4px] border border-line-strong bg-white p-2.5 text-black">
            <div className="size-20 shrink-0" dangerouslySetInnerHTML={{ __html: svg }} />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-black/60">OAGITECH · {region.code}</p>
              <p className="code break-all text-[13px] font-semibold leading-tight">{r.asset_tag}</p>
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-tight">{r.name}</p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
