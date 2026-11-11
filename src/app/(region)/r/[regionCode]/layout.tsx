import { notFound, redirect } from "next/navigation";
import { homeFor, requireContext } from "@/lib/session";
import { getRegion, listRegions } from "@/lib/regions";
import { ShellFrame, type NavItem } from "@/components/shell/shell-frame";

export default async function RegionLayout({ children, params }: { children: React.ReactNode; params: Promise<{ regionCode: string }> }) {
  const { regionCode } = await params;
  const ctx = await requireContext();
  // RLS returns nothing for a region this user may not see, so a manager of REG-001 gets a 404 for REG-002.
  const region = await getRegion(ctx.userId, regionCode);
  if (!region) notFound();
  if (!ctx.can("dashboard.region", region.id)) redirect(homeFor(ctx));

  const base = `/r/${region.code}`;
  const nav: NavItem[] = [{ href: base, label: "Dashboard", icon: "dashboard", exact: true }];
  if (ctx.can("rfq.read", region.id)) nav.push({ href: `${base}/rfqs`, label: "RFQs", icon: "rfq" });
  if (ctx.can("project.read", region.id)) nav.push({ href: `${base}/projects`, label: "Projects", icon: "projects" });
  if (ctx.can("crew.manage", region.id)) nav.push({ href: `${base}/crews`, label: "Crews", icon: "crews" });
  if (ctx.can("report.read", region.id)) nav.push({ href: `${base}/reports`, label: "Reports", icon: "reports" });
  if (ctx.can("checklist.template.manage", region.id) || ctx.can("crew.manage", region.id)) nav.push({ href: `${base}/checklists`, label: "Checklists", icon: "checklists" });
  if (ctx.can("equipment.read", region.id)) nav.push({ href: `${base}/equipment`, label: "Equipment", icon: "equipment" });
  if (ctx.can("employee.read", region.id)) nav.push({ href: `${base}/employees`, label: "Employees", icon: "users" });
  if (ctx.can("attendance.read", region.id) || ctx.can("attendance.manage", region.id))
    nav.push({ href: `${base}/attendance`, label: "Attendance", icon: "calendar" });

  const regions = ctx.isGlobal ? await listRegions(ctx.userId) : undefined;
  return (
    <ShellFrame
      area={region.name}
      nav={nav}
      user={{ name: ctx.name, email: ctx.email, roles: ctx.roles.map((r) => r.name) }}
      regions={regions?.map((r) => ({ code: r.code, name: r.name }))}
      currentRegion={region.code}
      contextLabel={region.name}
    >
      {children}
    </ShellFrame>
  );
}
