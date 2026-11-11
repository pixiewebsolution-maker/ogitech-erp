import type { Metadata } from "next";
import Link from "next/link";
import { requireContext } from "@/lib/session";
import { assetByToken, getAsset } from "@/modules/equipment/queries";
import { ASSET_STATUS } from "@/modules/equipment/schema";
import { DueCell } from "@/modules/equipment/components/equipment-list";
import { buttonClass, StatusTag } from "@/components/ui/primitives";
import { fmtDate } from "@/lib/format";

export const metadata: Metadata = { title: "Equipment label", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Landing page for a scanned QR label. Works on a phone for anyone signed in who may see the item; everyone else learns nothing. */
export default async function Scan({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ctx = await requireContext();
  const hit = await assetByToken(ctx.userId, token);
  const d = hit ? await getAsset(ctx.userId, hit.id) : null;
  const canOpen = !!d && ctx.can("dashboard.region", d.a.region_id);
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-4 px-4 py-8">
      <p className="font-display text-lg font-bold tracking-[0.08em]">OAGI&nbsp;TECH</p>
      {!d ? (
        <section className="rounded-panel border border-line bg-surface p-5 shadow-panel">
          <h1 className="text-xl font-semibold">Label not recognised</h1>
          <p className="mt-1.5 text-sm text-ink-2">Either this label is not an OAGITECH equipment label, or you do not have access to the item. Ask your branch administrator if you expected to see it.</p>
          <Link href="/" className={buttonClass("secondary", "md", "mt-4")}>Go to my portal</Link>
        </section>
      ) : (
        <section className="rounded-panel border border-line bg-surface p-5 shadow-panel">
          <div className="flex items-start justify-between gap-3">
            <p className="code text-lg">{d.a.asset_tag}</p>
            <StatusTag tone={ASSET_STATUS[d.a.status].tone}>{ASSET_STATUS[d.a.status].label}</StatusTag>
          </div>
          <h1 className="mt-2 text-2xl font-semibold leading-tight">{d.a.name}</h1>
          <p className="text-sm text-ink-2">{d.a.category_name} · {d.a.type_name}</p>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div><dt className="label">Region</dt><dd>{d.a.region_name}</dd></div>
            <div><dt className="label">City</dt><dd>{d.a.branch}</dd></div>
            <div><dt className="label">Serial number</dt><dd>{d.a.serial_no ?? "—"}</dd></div>
            <div><dt className="label">Custodian</dt><dd>{d.a.custodian ?? "—"}</dd></div>
          </dl>
          <div className="mt-4 border-t border-line pt-4"><p className="label mb-2">Calibration / inspection</p>
            <DueCell row={d.a} warn={d.warnCal} />
            {d.a.calibration_due && <p className="mt-2 text-[13px] text-ink-3">Calibration due {fmtDate(d.a.calibration_due)}</p>}
          </div>
          {d.a.status !== "available" && <p className="mt-4 rounded-control bg-sunken px-3 py-2 text-sm text-ink-2">Do not use this item for client work unless it is available and in calibration.</p>}
          {canOpen && <Link href={`/r/${d.a.region_code}/equipment/${d.a.id}`} className={buttonClass("primary", "lg", "mt-5 w-full")}>Open full record</Link>}
        </section>
      )}
    </main>
  );
}
