import type { Metadata } from "next";
import { requireRole } from "@/lib/session";
import { PageHeader } from "@/components/ui/primitives";
import { RfqList } from "@/modules/rfq/components/rfq-list";

export const metadata: Metadata = { title: "RFQs" };
export const dynamic = "force-dynamic";

export default async function AdminRfqs({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const filters = await searchParams;
  const ctx = await requireRole(["super_admin"]);
  return (
    <>
      <PageHeader title="Requests for quotation" description="Every RFQ sent by clients. Review it, then assign it to a region and its Branch Manager." />
      <RfqList userId={ctx.userId} basePath="/admin/rfqs" rowBase="/admin/rfqs" filters={filters} showClient />
    </>
  );
}
