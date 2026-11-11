import { requireRole } from "@/lib/session";
import { listRegions } from "@/lib/regions";
import { ShellFrame, type NavItem } from "@/components/shell/shell-frame";

const NAV: NavItem[] = [
  { href: "/admin", label: "Overview", icon: "dashboard", exact: true },
  { href: "/admin/regions", label: "Regions", icon: "map" },
  { href: "/admin/rfqs", label: "RFQs", icon: "rfq" },
  { href: "/admin/quotations", label: "Quotations", icon: "quote" },
  { href: "/admin/projects", label: "Projects", icon: "projects" },
  { href: "/admin/equipment", label: "Equipment", icon: "equipment" },
  { href: "/admin/checklists", label: "Checklists", icon: "checklists" },
  { href: "/admin/clients", label: "Clients", icon: "clients" },
  { href: "/admin/employees", label: "Employees", icon: "users" },
  { href: "/admin/users", label: "User accounts", icon: "accounts" },
  { href: "/admin/roles", label: "Roles & permissions", icon: "roles" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
  { href: "/admin/audit", label: "Audit log", icon: "audit" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireRole(["super_admin"]);
  const regions = await listRegions(ctx.userId);
  return (
    <ShellFrame
      area="Head Office"
      nav={NAV}
      user={{ name: ctx.name, email: ctx.email, roles: ctx.roles.map((r) => r.name) }}
      regions={regions.map((r) => ({ code: r.code, name: r.name }))}
      currentRegion={null}
      contextLabel="All regions"
    >
      {children}
    </ShellFrame>
  );
}
