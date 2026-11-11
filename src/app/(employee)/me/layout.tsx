import { redirect } from "next/navigation";
import { homeFor, requireContext } from "@/lib/session";
import { EmployeeFrame, type NavItem } from "@/components/shell/shell-frame";

const NAV: NavItem[] = [
  { href: "/me", label: "Today", icon: "home" },
  { href: "/me/tasks", label: "Tasks", icon: "tasks" },
  { href: "/account/security", label: "Security", icon: "security" },
];

export default async function EmployeeLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext();
  if (!ctx.roles.length) redirect(homeFor(ctx));
  return (
    <EmployeeFrame user={{ name: ctx.name, email: ctx.email, roles: ctx.roles.map((r) => r.name) }} nav={NAV}>
      {children}
    </EmployeeFrame>
  );
}
