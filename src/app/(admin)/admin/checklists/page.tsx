import type { Metadata } from "next";
import { requireRole } from "@/lib/session";
import { TemplateListView } from "@/modules/checklists/components/template-views";

export const metadata: Metadata = { title: "Checklists" };
export const dynamic = "force-dynamic";

export default async function AdminChecklists() {
  const ctx = await requireRole(["super_admin"]);
  return <TemplateListView userId={ctx.userId} base="/admin/checklists" canManage />;
}
