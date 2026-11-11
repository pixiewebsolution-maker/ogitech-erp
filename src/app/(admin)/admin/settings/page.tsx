import type { Metadata } from "next";
import { requireRole } from "@/lib/session";
import { withUser } from "@/lib/db";
import { PageHeader, Panel } from "@/components/ui/primitives";
import { saveBankDetails } from "@/modules/admin/settings-actions";
import { BankForm } from "@/modules/admin/components/bank-form";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const ctx = await requireRole(["super_admin"]);
  const rows = await withUser(ctx.userId, (tx) => tx.rows<{ key: string; value: unknown }>(`select key, value from settings where region_id is null`));
  const get = <T,>(k: string): T | undefined => rows.find((r) => r.key === k)?.value as T | undefined;
  const bank = get<{ bank?: string; account_name?: string; iban?: string }>("finance.bank_details") ?? {};
  const company = get<{ name?: string; email?: string; phone?: string; address?: string }>("company.profile") ?? {};
  return (
    <>
      <PageHeader title="Settings" description="Company-wide settings used across the portals." />
      <div className="space-y-6">
        <Panel title="Bank details for client payments" description="Shown to clients on every unpaid invoice. Leave empty to show “contact Accounts” instead.">
          <BankForm action={saveBankDetails} bank={bank} />
        </Panel>
        <Panel title="Company profile (read-only here)">
          <dl className="grid gap-4 sm:grid-cols-4 text-sm">
            {[["Name", company.name], ["Email", company.email], ["Phone", company.phone], ["Address", company.address]].map(([l, v]) => <div key={l as string}><dt className="label">{l}</dt><dd className="mt-0.5">{v ?? "—"}</dd></div>)}
          </dl>
          <p className="mt-3 text-[13px] text-ink-3">The email and phone appear in the client portal&apos;s support card.</p>
        </Panel>
      </div>
    </>
  );
}
