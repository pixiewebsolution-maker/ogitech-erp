import type { Metadata } from "next";
import { requireContext } from "@/lib/session";
import { withUser } from "@/lib/db";
import { fmtDate } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { PageHeader, Panel, StatusTag } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Company profile" };
export const dynamic = "force-dynamic";

const Item = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><dt className="label">{label}</dt><dd className="mt-0.5 text-sm text-ink">{children || <span className="text-ink-3">—</span>}</dd></div>
);

export default async function ClientProfile() {
  const ctx = await requireContext();
  const { client, contacts } = await withUser(ctx.userId, async (tx) => ({
    client: await tx.one<{ client_no: string; name: string; cr_number: string | null; vat_number: string | null; address: string | null; city: string | null; created_at: Date; status: string }>(
      `select client_no, name, cr_number, vat_number, address, city, created_at, status from clients where id = $1`, [ctx.client!.id]),
    contacts: await tx.rows<{ id: string; full_name: string; email: string; mobile: string | null; job_title: string | null; is_primary: boolean }>(
      `select id, full_name, email, mobile, job_title, is_primary from client_contacts where client_id = $1 order by is_primary desc, full_name`, [ctx.client!.id]),
  }));

  return (
    <>
      <PageHeader title="Company profile" description="The details OAGITECH holds for your company. To change them, contact your account manager." />
      <div className="space-y-6">
        <Panel title={client?.name ?? ""} actions={<StatusTag tone="ok">Active client</StatusTag>}>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Item label="Client number"><span className="code">{client?.client_no}</span></Item>
            <Item label="Commercial registration (CR)">{client?.cr_number}</Item>
            <Item label="VAT number">{client?.vat_number}</Item>
            <Item label="City">{client?.city}</Item>
            <Item label="Address">{client?.address}</Item>
            <Item label="Client since">{client ? fmtDate(client.created_at) : null}</Item>
          </dl>
        </Panel>
        <Panel title="Contacts with portal access" flush>
          <DataTable rows={contacts} rowKey={(c) => c.id} empty={{ title: "No contacts" }}
            columns={[
              { key: "n", header: "Name", cell: (c) => <span className="font-semibold">{c.full_name}{c.is_primary ? " (primary)" : ""}</span> },
              { key: "t", header: "Role", className: "text-ink-2", cell: (c) => c.job_title ?? "—" },
              { key: "e", header: "Email", cell: (c) => c.email },
              { key: "m", header: "Mobile", className: "text-ink-2", cell: (c) => c.mobile ?? "—" },
            ]} />
        </Panel>
      </div>
    </>
  );
}
