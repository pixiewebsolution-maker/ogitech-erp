import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Calendar, CircleCheck, ClipboardList, CreditCard, FileCheck2, FileDown, FilePlus2, FileText, Layers, Plus, Wallet, Zap, BadgeCheck } from "lucide-react";
import { requireContext } from "@/lib/session";
import { clientHome, listDocuments } from "@/modules/commercial/queries";
import { PROJECT_STATUS } from "@/modules/commercial/schema";
import { fmtDate, fmtMoney, fmtNumber } from "@/lib/format";
import { LinkButton } from "@/components/ui/primitives";
import { Card, DocRowItem, Empty, Kpi, Pill, toneToPill } from "@/components/client/parts";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });

function Due({ days }: { days: number }) {
  const label = days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : `Due in ${days} days`;
  return <Pill tone={days <= 7 ? "amber" : "blue"} className="h-8 px-3.5 text-sm">{label}</Pill>;
}

export default async function ClientDashboard() {
  const ctx = await requireContext();
  const client = ctx.client!;
  const [{ k, recent, upcoming }, docs] = await Promise.all([clientHome(ctx.userId, client.id), listDocuments(ctx.userId, { clientId: client.id, limit: 3 })]);

  return (
    <div className="space-y-6">
      <section className="relative -mx-4 -mt-6 overflow-hidden px-4 pb-2 pt-8 sm:-mx-8 sm:-mt-8 sm:px-8 sm:pt-9 lg:-mt-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/client/hero.jpg" alt="" aria-hidden width={568} height={160} className="pointer-events-none absolute right-0 top-0 hidden h-[190px] w-auto max-w-[55%] select-none object-cover object-left sm:block [mask-image:linear-gradient(to_right,transparent,black_38%)]" />
        <div className="relative">
          <p className="text-[17px] text-ink-2">Welcome back,</p>
          <h1 className="mt-1 text-[34px] font-bold leading-tight text-ink sm:text-[38px]">{client.name}</h1>
          <p className="mt-1.5 text-[16px] text-ink-2">Client Portal <span aria-hidden className="mx-1.5">·</span> OAGITECH</p>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_1.4fr]">
        <Kpi href="/client/projects?status=active" icon={<ClipboardList size={24} strokeWidth={1.7} />} tint="bg-[#dee8fe] text-[#3a62c8]" value={fmtNumber(k.active)} label="Active Projects" />
        <Kpi href="/client/rfqs?status=open" icon={<FileText size={24} strokeWidth={1.7} />} tint="bg-[#dee8fe] text-[#3a62c8]" value={fmtNumber(k.open_rfqs)} label="Open RFQs" />
        <Kpi href="/client/quotations?status=sent" icon={<Layers size={24} strokeWidth={1.7} />} tint="bg-[#fbf0df] text-[#e08a1e]" value={fmtNumber(k.pending_quotes)} label="Pending Quotation" />
        <Kpi href="/client/history" icon={<CircleCheck size={24} strokeWidth={1.7} />} tint="bg-[#dfecf1] text-[#2f8a7a]" value={fmtNumber(k.completed)} label="Completed Projects" />
        <Kpi href="/client/invoices?status=open" icon={<FileCheck2 size={24} strokeWidth={1.7} />} tint="bg-[#e0e7f5] text-[#4a5d85]" value={fmtMoney(k.outstanding)} label="Outstanding Payments" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.78fr)_minmax(0,1fr)]">
        <Card icon={<Layers size={24} strokeWidth={1.7} />} title="Recent Projects" href="/client/projects" flush>
          {recent.length === 0 ? <Empty title="No projects yet">When you accept a quotation, your project appears here with its project code.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[13.5px]">
                <thead><tr className="bg-sunken text-ink-2">
                  {["Project No.", "Project Title", "Service", "Location", "Status"].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-4 py-3 text-[13px] font-medium first:rounded-l-lg last:rounded-r-lg">{h}</th>)}
                </tr></thead>
                <tbody>
                  {recent.map((p) => (
                    <tr key={p.id} className="border-t border-line">
                      <td className="whitespace-nowrap px-4 py-3.5 font-medium"><Link href={`/client/projects/${p.id}`} className="text-ink hover:text-steel hover:underline">{p.project_code}</Link></td>
                      <td className="px-4 py-3.5 font-medium text-ink">{p.title}</td>
                      <td className="px-4 py-3.5 text-ink-2">{p.service_name}</td>
                      <td className="px-4 py-3.5 text-ink-2">{p.site_location ?? "—"}</td>
                      <td className="px-4 py-3.5"><Pill tone={toneToPill(PROJECT_STATUS[p.status].tone)} className="h-7 px-2.5 text-xs">{PROJECT_STATUS[p.status].label}</Pill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card icon={<FileText size={24} strokeWidth={1.7} />} title="RFQ & Quotation Summary">
          <dl className="grid grid-cols-3 divide-x divide-line pb-1 pt-3">
            {[["Open RFQs", k.open_rfqs, ""], ["Pending Quotation", k.pending_quotes, ""], ["Quotations", k.quotes_year, "(This Year)"]].map(([label, v, sub]) => (
              <div key={label} className="px-3 first:pl-0 last:pr-0">
                <dd className="text-[34px] font-bold leading-none text-ink">{v}</dd>
                <dt className="mt-2 text-[14px] leading-tight text-ink-2">{label} {sub && <span className="text-xs text-ink-3">{sub}</span>}</dt>
              </div>
            ))}
          </dl>
          <LinkButton href="/client/rfqs/new" variant="primary" size="lg" className="mt-7 w-full rounded-xl text-[16px]"><Plus size={19} aria-hidden /> Submit New RFQ</LinkButton>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card icon={<FileText size={24} strokeWidth={1.7} />} title="Latest Documents" href="/client/reports" flush>
          {docs.length === 0 ? <Empty title="No documents yet">Inspection reports and certificates appear here once they are released to you.</Empty> : (
            <ul>{docs.map((d) => <DocRowItem key={d.id} doc={{ file_id: d.file_id, title: undefined, original_name: d.title, size_bytes: d.size_bytes, mime: d.mime, date: d.issued_on ?? d.released_at, sub: d.project_code }} />)}</ul>
          )}
        </Card>

        <Card icon={<Calendar size={24} strokeWidth={1.7} />} title="Upcoming Services" href="/client/schedule" flush>
          {upcoming.length === 0 ? <Empty title="Nothing scheduled">Planned service dates for your projects will appear here.</Empty> : (
            <ul>
              {upcoming.map((u) => {
                const d = new Date(u.start_date + "T00:00:00Z");
                return (
                  <li key={u.id} className="flex items-center gap-4 border-t border-line px-6 py-3.5 first:border-t-0">
                    <span aria-hidden className="grid size-[52px] shrink-0 place-items-center rounded-xl bg-[#f0f3fd] text-center leading-none">
                      <span><span className="block text-[19px] font-bold text-ink">{d.getUTCDate()}</span><span className="mt-0.5 block text-[13px] text-ink-2">{MONTH.format(d)}</span></span>
                    </span>
                    <span className="min-w-0 flex-1 leading-tight">
                      <Link href={`/client/projects/${u.id}`} className="block truncate text-[15px] font-semibold text-ink hover:underline">{u.title}</Link>
                      <span className="mt-0.5 block truncate text-[13px] text-ink-3">{u.project_code} · {u.site_location ?? fmtDate(u.start_date)}</span>
                    </span>
                    <Due days={u.days} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <Card icon={<Zap size={24} strokeWidth={1.7} />} title="Quick Actions">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { href: "/client/rfqs/new", icon: <FilePlus2 size={26} strokeWidth={1.6} />, label: "Submit RFQ" },
            { href: "/client/service-requests/new", icon: <BadgeCheck size={26} strokeWidth={1.6} />, label: "Request a Service" },
            { href: "/client/reports", icon: <FileDown size={26} strokeWidth={1.6} />, label: "Download Reports" },
            { href: "/client/invoices?status=open", icon: <CreditCard size={26} strokeWidth={1.6} />, label: "Make a Payment" },
          ].map((a) => (
            <Link key={a.label} href={a.href} className="group flex h-[72px] items-center gap-4 rounded-2xl border border-line bg-surface px-4 text-[16px] font-semibold text-ink shadow-[0_1px_2px_rgb(16_40_80/0.04)] hover:border-line-strong hover:shadow-pop">
              <span aria-hidden className="grid size-12 place-items-center rounded-xl bg-[#e4ecfc] text-[#2b5cc9]">{a.icon}</span>
              <span className="flex-1">{a.label}</span>
              <ArrowRight size={18} aria-hidden className="text-ink-3 group-hover:text-ink" />
            </Link>
          ))}
        </div>
      </Card>
    </div>
  );
}

void Wallet;
