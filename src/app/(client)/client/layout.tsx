import { redirect } from "next/navigation";
import { homeFor, requireContext } from "@/lib/session";
import { clientShellCounts } from "@/modules/commercial/queries";
import { ClientShell, type ClientNav } from "@/components/client/client-shell";

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext();
  if (!ctx.client) redirect(homeFor(ctx));
  const c = await clientShellCounts(ctx.userId, ctx.client.id);
  const nav: ClientNav[] = [
    { href: "/client", label: "Dashboard", icon: "dashboard", exact: true },
    { href: "/client/rfqs", label: "My RFQs", icon: "rfq", badge: c.rfqs, badgeStyle: "blue" },
    { href: "/client/quotations", label: "Quotations", icon: "quotation", badge: c.quotes, badgeStyle: "white" },
    { href: "/client/projects", label: "Projects", icon: "project" },
    { href: "/client/service-requests", label: "Service Requests", icon: "service" },
    { href: "/client/reports", label: "Reports & Certificates", icon: "report" },
    { href: "/client/invoices", label: "Invoices & Payments", icon: "invoice" },
    { href: "/client/history", label: "Service History", icon: "history" },
    { href: "/client/profile", label: "Company Profile", icon: "company" },
  ];
  return (
    <ClientShell nav={nav} clientName={ctx.client.name} user={{ name: ctx.client.contactName, email: ctx.email }} unread={c.unread}
      support={{ email: c.support.email, phone: c.support.phone }}>
      {children}
    </ClientShell>
  );
}
