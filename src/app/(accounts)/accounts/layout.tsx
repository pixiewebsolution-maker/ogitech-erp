import { requireRole, ACCOUNTS_ROLE_KEYS } from "@/lib/session";
import { ShellFrame, type NavItem } from "@/components/shell/shell-frame";

const NAV: NavItem[] = [
  { href: "/accounts", label: "Overview", icon: "receipt", exact: true },
  { href: "/accounts/invoices", label: "Invoices", icon: "invoices" },
  { href: "/accounts/payments", label: "Payment notices", icon: "payments" },
];

export default async function AccountsLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireRole([...ACCOUNTS_ROLE_KEYS, "super_admin"]);
  return (
    <ShellFrame area="Head Office Accounts" nav={NAV} user={{ name: ctx.name, email: ctx.email, roles: ctx.roles.map((r) => r.name) }} contextLabel="Accounts · all regions">
      {children}
    </ShellFrame>
  );
}
