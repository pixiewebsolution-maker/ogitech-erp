import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { withUser } from "@/lib/db";
import { fmtDate, fmtNumber } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { PageHeader, Panel, StatusTag } from "@/components/ui/primitives";
import { createClient } from "@/modules/rfq/admin-actions";
import { CreateClientForm } from "@/modules/rfq/components/triage-forms";
import { resetUserPassword, setUserActive } from "@/modules/admin/actions";
import { UserRowActions } from "@/modules/admin/components/admin-forms";

export const metadata: Metadata = { title: "Clients" };
export const dynamic = "force-dynamic";

type Row = {
  id: string; client_no: string; name: string; city: string | null; region_code: string | null; created_at: Date; is_sample: boolean;
  rfqs: string; open_rfqs: string; contact_name: string | null; contact_email: string | null; user_id: string | null; is_active: boolean | null;
};

export default async function ClientsPage() {
  const ctx = await requireRole(["super_admin"]);
  const rows = await withUser(ctx.userId, (tx) => tx.rows<Row>(
    `select c.id, c.client_no, c.name, c.city, rg.code as region_code, c.created_at, c.is_sample,
            (select count(*) from rfqs r where r.client_id = c.id)::text as rfqs,
            (select count(*) from rfqs r where r.client_id = c.id and r.status in ('submitted','under_review','assigned','in_estimation','quoted'))::text as open_rfqs,
            cc.full_name as contact_name, cc.email as contact_email, cc.user_id, p.is_active
       from clients c left join regions rg on rg.id = c.region_id
       left join client_contacts cc on cc.client_id = c.id and cc.is_primary
       left join profiles p on p.user_id = cc.user_id
      order by c.name`));

  return (
    <>
      <PageHeader title="Clients" description="Client companies and their portal access. A client joins a region when its first RFQ is assigned." />
      <Panel flush className="mb-6">
        <DataTable rows={rows} rowKey={(r) => r.id} empty={{ title: "No clients yet", message: "Create a client below to give them portal access." }}
          columns={[
            { key: "no", header: "No.", cell: (r) => <span className="code text-ink-2">{r.client_no}</span> },
            { key: "n", header: "Company", cell: (r) => <span className="font-semibold">{r.name}{r.is_sample && <span className="ml-2 align-middle"><StatusTag tone="info">Demo</StatusTag></span>}</span> },
            { key: "c", header: "Primary contact", cell: (r) => (r.contact_name ? <span>{r.contact_name}<span className="block text-[13px] text-ink-3">{r.contact_email}</span></span> : "—") },
            { key: "r", header: "Region", cell: (r) => (r.region_code ? <span className="code">{r.region_code}</span> : <span className="text-ink-3">Unassigned</span>) },
            { key: "q", header: "RFQs", align: "right", cell: (r) => <Link href={`/admin/rfqs?q=${encodeURIComponent(r.name)}`} className="text-steel underline">{fmtNumber(r.rfqs)} ({r.open_rfqs} open)</Link> },
            { key: "d", header: "Since", className: "whitespace-nowrap text-ink-2", cell: (r) => fmtDate(r.created_at) },
            { key: "a", header: "", align: "right", cell: (r) => r.user_id && r.is_active !== null ? (
              <UserRowActions name={r.contact_name ?? r.name} isActive={r.is_active} isSelf={false}
                resetAction={resetUserPassword.bind(null, r.user_id)} activeAction={setUserActive.bind(null, r.user_id, !r.is_active)} />) : null },
          ]} />
      </Panel>
      <Panel title="Create a client" description="Creates the company and the first contact's sign-in. The temporary password is shown once.">
        <CreateClientForm action={createClient} />
      </Panel>
    </>
  );
}
