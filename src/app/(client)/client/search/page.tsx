import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { requireContext } from "@/lib/session";
import { clientSearch } from "@/modules/commercial/queries";
import { Card, ClientHeading, Empty } from "@/components/client/parts";

export const metadata: Metadata = { title: "Search" };
export const dynamic = "force-dynamic";

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><h3 className="px-6 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-ink-3">{title}</h3><ul>{children}</ul></div>;
}
const Row = ({ href, a, b }: { href: string; a: string; b: string }) => (
  <li className="border-t border-line first:border-t-0"><Link href={href} className="flex items-baseline justify-between gap-4 px-6 py-3 hover:bg-sunken"><span className="min-w-0 truncate text-[15px] font-medium text-ink">{a}</span><span className="shrink-0 text-[13px] text-ink-3">{b}</span></Link></li>
);

export default async function ClientSearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim();
  const ctx = await requireContext();
  const r = q.length >= 2 ? await clientSearch(ctx.userId, ctx.client!.id, q) : null;
  const total = r ? r.rfqs.length + r.projects.length + r.quotes.length + r.invoices.length + r.docs.length : 0;
  return (
    <>
      <ClientHeading title={q ? `Search: “${q}”` : "Search"} description="Search your RFQs, quotations, projects, invoices and documents." />
      <Card icon={<Search size={24} strokeWidth={1.7} />} title="Results" flush>
        {!r ? <Empty title="Type at least two characters">Use the search box at the top of the page.</Empty> : total === 0 ? <Empty title="Nothing found">Try a project code, an RFQ number or a word from the title.</Empty> : (
          <div className="pb-3">
            {r.rfqs.length > 0 && <Group title="RFQs and service requests">{r.rfqs.map((x) => <Row key={x.id} href={`/client/rfqs/${x.id}`} a={`${x.rfq_no} · ${x.title}`} b={x.status.replace("_", " ")} />)}</Group>}
            {r.quotes.length > 0 && <Group title="Quotations">{r.quotes.map((x) => <Row key={x.id} href={`/client/quotations/${x.id}`} a={`${x.quote_no} · ${x.rfq_title}`} b={x.status} />)}</Group>}
            {r.projects.length > 0 && <Group title="Projects">{r.projects.map((x) => <Row key={x.id} href={`/client/projects/${x.id}`} a={`${x.project_code} · ${x.title}`} b={x.status.replace("_", " ")} />)}</Group>}
            {r.invoices.length > 0 && <Group title="Invoices">{r.invoices.map((x) => <Row key={x.id} href={`/client/invoices/${x.id}`} a={`${x.invoice_no} · ${x.project_code}`} b={x.status.replace("_", " ")} />)}</Group>}
            {r.docs.length > 0 && <Group title="Reports and certificates">{r.docs.map((x) => <Row key={x.id} href={`/client/projects/${x.project_id}`} a={x.title} b={x.project_code} />)}</Group>}
          </div>
        )}
      </Card>
    </>
  );
}
