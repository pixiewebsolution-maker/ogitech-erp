import type { Metadata } from "next";
import { requireRole } from "@/lib/session";
import { TemplateEditorView } from "@/modules/checklists/components/template-views";

export const metadata: Metadata = { title: "Checklist" };
export const dynamic = "force-dynamic";

export default async function AdminChecklist({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireRole(["super_admin"]);
  return <TemplateEditorView userId={ctx.userId} id={id} base="/admin/checklists" canManage />;
}
