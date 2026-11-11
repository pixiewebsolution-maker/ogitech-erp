import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { withUser } from "@/lib/db";
import { fmtDateTime, fmtNumber } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { Button, buttonClass, Input, PageHeader, Panel, StatusTag } from "@/components/ui/primitives";
import { createHeadOfficeAccount, resetUserPassword, setUserActive } from "@/modules/admin/actions";
import { CreateAccountForm, UserRowActions } from "@/modules/admin/components/admin-forms";

export const metadata: Metadata = { title: "User accounts" };
export const dynamic = "force-dynamic";

type Row = {
  user_id: string; full_name: string; email: string; is_active: boolean; must_change_password: boolean; two_factor: boolean;
  roles: string | null; last_sign_in: Date | null; employee_id: string | null; employee_region: string | null;
};
const PAGE = 40;

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireRole(["super_admin"]);
  const page = Math.max(1, Number(sp.page) || 1);
  const q = sp.q?.trim().replace(/[%_]/g, "") ?? "";

  const { rows, total } = await withUser(ctx.userId, async (tx) => {
    const like = q ? `%${q}%` : null;
    const total = await tx.one<{ n: string }>(
      `select count(*)::text as n from profiles p join "user" u on u.id = p.user_id where ($1::text is null or p.full_name ilike $1 or u.email ilike $1)`, [like]);
    const rows = await tx.rows<Row>(
      `select p.user_id, p.full_name, u.email, p.is_active, p.must_change_password, coalesce(u."twoFactorEnabled", false) as two_factor,
              (select string_agg(r.name || coalesce(' · ' || rg.code, ''), ', ' order by r.name)
                 from user_roles ur join roles r on r.id = ur.role_id left join regions rg on rg.id = ur.region_id where ur.user_id = p.user_id) as roles,
              (select max(s."createdAt") from session s where s."userId" = p.user_id) as last_sign_in,
              e.id as employee_id, rg2.code as employee_region
         from profiles p join "user" u on u.id = p.user_id
         left join employees e on e.user_id = p.user_id
         left join regions rg2 on rg2.id = e.region_id
        where ($1::text is null or p.full_name ilike $1 or u.email ilike $1)
        order by p.full_name limit ${PAGE} offset ${(page - 1) * PAGE}`, [like]);
    return { rows, total: Number(total!.n) };
  });
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <>
      <PageHeader title="User accounts" description="Everyone who can sign in. Regional staff accounts are created from the employee record; Head Office accounts are created here." />

      <form method="get" className="mb-4 flex flex-wrap items-end gap-3 rounded-panel border border-line bg-surface p-4 shadow-panel">
        <label className="min-w-[16rem] flex-1"><span className="label">Search</span><Input name="q" defaultValue={q} placeholder="Name or email" className="mt-1" /></label>
        <Button type="submit" variant="primary">Search</Button>
        {q && <Link href="/admin/users" className={buttonClass("ghost")}>Clear</Link>}
      </form>

      <Panel flush className="mb-6">
        <DataTable
          rows={rows}
          rowKey={(r) => r.user_id}
          empty={{ title: "No accounts match" }}
          columns={[
            { key: "n", header: "Name", cell: (r) => r.employee_id && r.employee_region
              ? <Link className="font-semibold text-steel underline" href={`/r/${r.employee_region}/employees/${r.employee_id}`}>{r.full_name}</Link>
              : <span className="font-semibold">{r.full_name}</span> },
            { key: "e", header: "Email", className: "text-ink-2", cell: (r) => r.email },
            { key: "r", header: "Role", cell: (r) => r.roles ?? "—" },
            { key: "s", header: "Status", cell: (r) => (
              <span className="flex flex-wrap gap-1.5">
                <StatusTag tone={r.is_active ? "ok" : "neutral"}>{r.is_active ? "Enabled" : "Disabled"}</StatusTag>
                {r.must_change_password && <StatusTag tone="watch">Password pending</StatusTag>}
                {r.two_factor && <StatusTag tone="info">2FA</StatusTag>}
              </span>) },
            { key: "l", header: "Last sign-in", className: "whitespace-nowrap text-ink-2", cell: (r) => fmtDateTime(r.last_sign_in) },
            { key: "a", header: "", align: "right", cell: (r) => (
              <UserRowActions name={r.full_name} isActive={r.is_active} isSelf={r.user_id === ctx.userId}
                resetAction={resetUserPassword.bind(null, r.user_id)} activeAction={setUserActive.bind(null, r.user_id, !r.is_active)} />) },
          ]}
        />
      </Panel>
      <div className="mb-8 flex items-center justify-between text-sm text-ink-2">
        <span>{fmtNumber(total)} account{total === 1 ? "" : "s"} · page {page} of {pages}</span>
        <div className="flex gap-2">
          {page > 1 && <Link className={buttonClass("secondary")} href={`/admin/users?${new URLSearchParams({ ...(q ? { q } : {}), page: String(page - 1) })}`}>Previous</Link>}
          {page < pages && <Link className={buttonClass("secondary")} href={`/admin/users?${new URLSearchParams({ ...(q ? { q } : {}), page: String(page + 1) })}`}>Next</Link>}
        </div>
      </div>

      <Panel title="Create a Head Office account" description="Super Admin and Accounts staff work across all regions. Two-factor authentication is mandatory for these roles (when enabled in settings).">
        <CreateAccountForm action={createHeadOfficeAccount} />
      </Panel>
    </>
  );
}
