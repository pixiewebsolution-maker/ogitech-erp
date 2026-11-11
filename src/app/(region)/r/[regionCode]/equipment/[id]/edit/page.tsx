import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { assetFormOptions, getAsset } from "@/modules/equipment/queries";
import { updateAsset } from "@/modules/equipment/actions";
import { AssetForm } from "@/modules/equipment/components/asset-form";
import { PageHeader, Panel } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Edit equipment" };
export const dynamic = "force-dynamic";

export default async function EditAsset({ params }: { params: Promise<{ regionCode: string; id: string }> }) {
  const { regionCode, id } = await params;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  const d = await getAsset(ctx.userId, id);
  if (!region || !d || d.a.region_id !== region.id || !ctx.can("equipment.manage", region.id) || d.a.status === "disposed") notFound();
  const a = d.a;
  const options = await assetFormOptions(ctx.userId, region.id);
  return (
    <>
      <p className="mb-2 text-sm"><Link href={`/r/${region.code}/equipment/${a.id}`} className="font-medium text-steel underline">{a.asset_tag}</Link></p>
      <PageHeader title="Edit equipment" description="The equipment ID, QR code and type stay the same." />
      <Panel>
        <AssetForm editing action={updateAsset.bind(null, a.id)} options={options}
          defaults={{ type_id: a.type_id, branch_id: a.branch_id, name: a.name, manufacturer: a.manufacturer, model: a.model, serial_no: a.serial_no, purchase_date: a.purchase_date,
            supplier: a.supplier, purchase_cost: a.purchase_cost, custodian_employee_id: a.custodian_employee_id, condition: a.condition, quantity: String(a.quantity), notes: a.notes }} />
      </Panel>
    </>
  );
}
