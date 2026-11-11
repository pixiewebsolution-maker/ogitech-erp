import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/ui/form";
import { DataTable } from "@/components/ui/data-table";
import { Alert, PageHeader, Panel, StatusTag } from "@/components/ui/primitives";
import { PlainAction } from "@/modules/commercial/components/quote-forms";
import { fmtDate } from "@/lib/format";
import { addItem, createTemplate, deleteItem, deleteTemplate, newVersion, setTemplateStatus } from "../actions";
import { getTemplate, listTemplates } from "../queries";
import { ITEM_TYPE_LABEL, TEMPLATE_STATUS } from "../schema";
import { ItemForm, TemplateForm } from "./forms";

export async function TemplateListView({ userId, base, canManage }: { userId: string; base: string; canManage: boolean }) {
  const rows = await listTemplates(userId);
  return (
    <>
      <PageHeader title="Checklists" description="Inspection checklists given to tasks. Anyone can read an approved checklist; QA/QC and Head Office write them. Once approved a checklist is frozen: changes are made as a new version, so earlier reports never change." />
      <div className="mb-6"><Alert tone="info">The first checklist is a placeholder so the flow can be tried end to end. Replace it with the client’s own checklists when they arrive: create the checklist, add its items, approve it, then choose it when assigning a task.</Alert></div>
      <div className="space-y-6">
        <Panel flush>
          <DataTable rows={rows} rowKey={(t) => t.id} empty={{ title: "No checklists yet", message: canManage ? "Create the first one below." : undefined }}
            columns={[
              { key: "n", header: "Checklist", cell: (t) => <><Link href={`${base}/${t.id}`} className="font-semibold text-steel underline">{t.name}</Link>{t.is_sample && <span className="ml-2 text-[13px] text-ink-3">(placeholder)</span>}{t.description && <span className="block text-[13px] text-ink-3">{t.description}</span>}</> },
              { key: "v", header: "Version", cell: (t) => `v${t.version}` },
              { key: "i", header: "Items", align: "right", cell: (t) => t.items },
              { key: "u", header: "Used by tasks", align: "right", cell: (t) => t.used },
              { key: "s", header: "Status", cell: (t) => <StatusTag tone={TEMPLATE_STATUS[t.status].tone}>{TEMPLATE_STATUS[t.status].label}</StatusTag> },
            ]} />
        </Panel>
        {canManage && <Panel title="New checklist"><TemplateForm action={createTemplate.bind(null, base)} /></Panel>}
      </div>
    </>
  );
}

export async function TemplateEditorView({ userId, id, base, canManage }: { userId: string; id: string; base: string; canManage: boolean }) {
  const d = await getTemplate(userId, id);
  if (!d) notFound();
  const { t, items } = d;
  const draft = t.status === "draft";
  const sections = [...new Set(items.map((i) => i.section))];
  return (
    <>
      <p className="mb-2 text-sm"><Link href={base} className="font-medium text-steel underline">All checklists</Link></p>
      <PageHeader title={t.name} description={t.description ?? undefined}
        actions={<><span className="code">v{t.version}</span><StatusTag tone={TEMPLATE_STATUS[t.status].tone}>{TEMPLATE_STATUS[t.status].label}</StatusTag></>} />
      <div className="space-y-6">
        {!draft && <Alert tone="info">{t.status === "approved" ? `Approved${t.approved_at ? ` on ${fmtDate(t.approved_at)}` : ""} and frozen. ${t.used} ${t.used === 1 ? "task uses" : "tasks use"} it. To change it, make a new version.` : "Retired: it can no longer be given to new tasks. Tasks already using it keep working."}</Alert>}
        {sections.length === 0 ? <Panel><p className="text-sm text-ink-2">No items yet.{canManage && draft ? " Add the first item below." : ""}</p></Panel> : sections.map((s) => (
          <Panel key={s} title={s} flush>
            <DataTable rows={items.filter((i) => i.section === s)} rowKey={(i) => i.id} empty={{ title: "" }}
              columns={[
                { key: "l", header: "Question or check", cell: (i) => <span className="font-medium">{i.label}</span> },
                { key: "t", header: "Type", className: "text-ink-2", cell: (i) => <>{ITEM_TYPE_LABEL[i.type]}{i.type === "measurement" && (i.min_value || i.max_value) && <span className="block text-[13px] text-ink-3">{i.min_value ?? "any"} to {i.max_value ?? "any"} {i.unit}</span>}{i.type === "select" && <span className="block text-[13px] text-ink-3">{i.options?.join(" · ")}</span>}</> },
                { key: "r", header: "Required", cell: (i) => (i.required ? "Yes" : "No") },
                ...(canManage && draft ? [{ key: "x", header: "", align: "right" as const, cell: (i: typeof items[number]) => <ConfirmButton variant="secondary" label="Remove" title="Remove this item?" message={i.label} confirmLabel="Remove" action={deleteItem.bind(null, i.id)} /> }] : []),
              ]} />
          </Panel>
        ))}
        {canManage && draft && <Panel title="Add an item"><ItemForm action={addItem.bind(null, t.id)} sections={sections} /></Panel>}
        {canManage && (
          <Panel title="Status">
            <div className="flex flex-wrap items-start gap-6">
              {draft && <PlainAction action={setTemplateStatus.bind(null, t.id, "approved")} label="Approve checklist" pending="Approving…" hint="Freezes the items and makes it available to tasks." />}
              {draft && <ConfirmButton variant="secondary" label="Delete draft" title="Delete this draft?" message="The draft and its items are deleted." confirmLabel="Delete" action={deleteTemplate.bind(null, base, t.id)} />}
              {t.status === "approved" && <PlainAction variant="secondary" action={newVersion.bind(null, base, t.id)} label="Make a new version" pending="Copying…" hint="Copies the items into a new draft you can edit. Existing tasks keep this version." />}
              {t.status === "approved" && <ConfirmButton variant="secondary" label="Retire" title="Retire this checklist?" message="It can no longer be chosen for new tasks. Tasks already using it keep working." confirmLabel="Retire" action={setTemplateStatus.bind(null, t.id, "retired")} />}
            </div>
          </Panel>
        )}
      </div>
    </>
  );
}
