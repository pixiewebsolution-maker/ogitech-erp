import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { catalogue } from "@/modules/equipment/queries";
import { updateEquipmentType } from "@/modules/equipment/actions";
import { TypeForm } from "@/modules/equipment/components/type-form";
import { Alert, PageHeader, Panel } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Equipment catalogue" };
export const dynamic = "force-dynamic";

export default async function CataloguePage() {
  const ctx = await requireRole(["super_admin"]);
  const rows = await catalogue(ctx.userId);
  const cats = [...new Set(rows.map((r) => r.cat_code))];
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/admin/equipment" className="font-medium text-steel underline">Equipment</Link></p>
      <PageHeader title="Equipment catalogue" description="The company-wide list of equipment types. Every region registers its own items against these types; the settings below decide which items need calibration or periodic inspection." />
      <div className="mb-6"><Alert tone="info">
        The calibration and inspection flags were set from the equipment list supplied. Quality should confirm each one before go-live. Changing a flag affects alerts and project allocation straight away; it does not alter any certificate.
      </Alert></div>
      <div className="space-y-6">
        {cats.map((c) => {
          const items = rows.filter((r) => r.cat_code === c);
          return (
            <Panel key={c} title={items[0].cat_name} description={`${items.length} types · ${items.reduce((s, i) => s + Number(i.assets), 0)} items registered`} flush>
              <ul className="divide-y divide-line">
                {items.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3">
                    <div className="min-w-0 flex-1 basis-64">
                      <p className="text-sm font-medium text-ink">{t.name}</p>
                      <p className="text-[13px] text-ink-3">{t.tracking_mode === "quantity" ? "Tracked by quantity" : "Serialised"} · {t.assets} registered</p>
                    </div>
                    <TypeForm action={updateEquipmentType.bind(null, t.id)} cal={t.requires_calibration} insp={t.requires_inspection} interval={t.interval_days} />
                  </li>
                ))}
              </ul>
            </Panel>
          );
        })}
      </div>
    </>
  );
}
