import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { assetFormOptions } from "@/modules/equipment/queries";
import { registerAsset } from "@/modules/equipment/actions";
import { AssetForm } from "@/modules/equipment/components/asset-form";
import { PageHeader, Panel } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Register equipment" };
export const dynamic = "force-dynamic";

export default async function NewAsset({ params }: { params: Promise<{ regionCode: string }> }) {
  const { regionCode } = await params;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !ctx.can("equipment.manage", region.id)) notFound();
  const options = await assetFormOptions(ctx.userId, region.id);
  return (
    <>
      <p className="mb-2 text-sm"><Link href={`/r/${region.code}/equipment`} className="font-medium text-steel underline">All equipment</Link></p>
      <PageHeader title="Register equipment" description={`Adds one item to the ${region.name} register. The equipment ID and QR code are generated for you and cannot be changed later.`} />
      <Panel><AssetForm action={registerAsset.bind(null, region.code)} options={options} /></Panel>
    </>
  );
}
