import type { Metadata } from "next";
import Link from "next/link";
import { requireRole, TWO_FACTOR_REQUIRED } from "@/lib/session";
import { withUser } from "@/lib/db";
import { fmtDateTime, fmtNumber } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { Alert, PageHeader, Panel, StatStrip, StatusTag } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

type RegionRow = { code: string; name: string; cities: string; accounts: string; employees: string; vacant: string };
type AuditRow = { id: string; at: Date; actor: string | null; action: string; table_name: string | null; region_code: string | null };

export default async function AdminOverview() {
  const ctx = await requireRole(["super_admin"]);

  const data = await withUser(ctx.userId, async (tx) => {
    const totals = await tx.one<{ regions: string; cities: string; accounts: string; no2fa: string; events24: string; employees: string; vacant: string; rfqs_pending: string }>(`
      select
        (select count(*) from rfqs where status in ('submitted','under_review'))                          as rfqs_pending,
        (select count(*) from employees where status in ('active','on_leave','suspended'))                as employees,
        (select coalesce(sum(authorised_qty), 0) from region_positions)
          - (select count(*) from employees where status in ('active','on_leave','suspended'))             as vacant,
        (select count(*) from regions where is_active)                                         as regions,
        (select count(*) from branches where region_id is not null and is_active)              as cities,
        (select count(*) from profiles where is_active)                                        as accounts,
        (select count(*) from profiles p join "user" u on u.id = p.user_id
          where p.is_active and coalesce(u."twoFactorEnabled", false) = false
            and exists (select 1 from user_roles ur join roles r on r.id = ur.role_id
                         where ur.user_id = p.user_id and r.requires_2fa))                      as no2fa,
        (select count(*) from audit_logs where at > now() - interval '24 hours')               as events24`);
    const regions = await tx.rows<RegionRow>(`
      select r.code, r.name,
             (select count(*) from branches b where b.region_id = r.id and b.is_active)::text as cities,
             (select count(distinct ur.user_id) from user_roles ur where ur.region_id = r.id)::text as accounts,
             (select count(*) from employees e where e.region_id = r.id and e.status in ('active','on_leave','suspended'))::text as employees,
             ((select coalesce(sum(authorised_qty), 0) from region_positions rp where rp.region_id = r.id)
               - (select count(*) from employees e where e.region_id = r.id and e.status in ('active','on_leave','suspended')))::text as vacant
        from regions r order by r.sort_order`);
    const audit = await tx.rows<AuditRow>(`
      select a.id::text, a.at, p.full_name as actor, a.action, a.table_name, rg.code as region_code
        from audit_logs a
        left join profiles p on p.user_id = a.actor_user_id
        left join regions rg on rg.id = a.region_id
       order by a.id desc limit 8`);
    return { totals: totals!, regions, audit };
  });

  const t = data.totals;
  const privilegedGap = TWO_FACTOR_REQUIRED ? Number(t.no2fa) : 0;

  return (
    <>
      <PageHeader title="Company overview" description="Live figures across all regions, calculated from the database." />

      {privilegedGap > 0 && (
        <div className="mb-6">
          <Alert tone="restrict" title="Two-factor authentication pending">
            {privilegedGap} privileged {privilegedGap === 1 ? "account has" : "accounts have"} not set up two-factor authentication yet.
            They are blocked from the system until they do.
          </Alert>
        </div>
      )}

      <StatStrip stats={[
        { label: "Regions", value: fmtNumber(t.regions) },
        { label: "Employees", value: fmtNumber(t.employees), hint: `${fmtNumber(t.vacant)} vacant positions` },
        { label: "RFQs awaiting action", value: fmtNumber(t.rfqs_pending), tone: Number(t.rfqs_pending) > 0 ? "watch" : "ok", hint: "Submitted or under review" },
        { label: "Branch cities", value: fmtNumber(t.cities) },
        { label: "Active accounts", value: fmtNumber(t.accounts) },
        TWO_FACTOR_REQUIRED
          ? { label: "Privileged without 2FA", value: fmtNumber(t.no2fa), tone: privilegedGap ? "restrict" : "ok" }
          : { label: "Two-factor requirement", value: "Off", hint: "Set REQUIRE_2FA=true to enforce", tone: "watch" },
        { label: "Audit events, 24 h", value: fmtNumber(t.events24) },
      ]} />

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Regions" flush actions={<Link href="/admin/regions" className="text-sm font-medium text-steel underline">All regions</Link>}>
          <DataTable
            rows={data.regions}
            rowKey={(r) => r.code}
            empty={{ title: "No regions yet", message: "Run the database seed to create the five regions." }}
            columns={[
              { key: "code", header: "Code", cell: (r) => <Link href={`/r/${r.code}`} className="code text-steel underline">{r.code}</Link> },
              { key: "name", header: "Region", cell: (r) => r.name },
              { key: "employees", header: "Employees", align: "right", cell: (r) => fmtNumber(r.employees) },
              { key: "vacant", header: "Vacant", align: "right", cell: (r) => (Number(r.vacant) > 0 ? <StatusTag tone="watch">{r.vacant}</StatusTag> : <StatusTag tone="ok">0</StatusTag>) },
              { key: "cities", header: "Cities", align: "right", cell: (r) => fmtNumber(r.cities) },
            ]}
          />
        </Panel>

        <Panel title="Recent activity" flush actions={<Link href="/admin/audit" className="text-sm font-medium text-steel underline">Full audit log</Link>}>
          <DataTable
            rows={data.audit}
            rowKey={(r) => r.id}
            empty={{ title: "No activity recorded yet" }}
            columns={[
              { key: "at", header: "When", cell: (r) => <span className="whitespace-nowrap text-ink-2">{fmtDateTime(r.at)}</span> },
              { key: "actor", header: "By", cell: (r) => r.actor ?? <span className="text-ink-3">System</span> },
              { key: "action", header: "Action", cell: (r) => <StatusTag tone="neutral">{r.action}</StatusTag> },
              { key: "table", header: "Record", cell: (r) => r.table_name ?? "—" },
            ]}
          />
        </Panel>
      </div>
    </>
  );
}
