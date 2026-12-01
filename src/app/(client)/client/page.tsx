import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Calendar, ChevronRight, CircleCheck, ClipboardList, FileCheck2, FileText, Layers, Plus, Wallet } from "lucide-react";
import { requireContext } from "@/lib/session";
import { clientHome, listDocuments } from "@/modules/commercial/queries";
import { PROJECT_STATUS } from "@/modules/commercial/schema";
import { fmtDate, fmtMoney, fmtNumber } from "@/lib/format";
import { LinkButton } from "@/components/ui/primitives";
import { Card, DocRowItem, Empty, Kpi, Pill, toneToPill } from "@/components/client/parts";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });

/** "Book a Service" cards. Each opens the RFQ form with the service picker filtered to that family (and search term). */
const BOOK = [
  { img: "equipment-tools", w: 168, h: 135, title: ["Equipment &", "Tools Inspection"], family: "SIN" },
  { img: "ppe", w: 162, h: 156, title: ["PPE", "Inspection"], family: "PPE" },
  { img: "ndt", w: 153, h: 126, title: ["NDT Services"], sub: "(Civil & Mechanical)", family: "NDT" },
  { img: "calibration", w: 132, h: 159, title: ["Calibration", "Services"], family: "CAL" },
  { img: "pressure-test", w: 150, h: 165, title: ["Pressure", "Test Services"], family: "PRT" },
  { img: "underwater-marine", w: 177, h: 144, title: ["Underwater &", "Marine Services"], family: "UWI" },
  { img: "lifting", w: 96, h: 180, title: ["Lifting Equipment", "Inspection"], family: "SIN", q: "lifting" },
  { img: "software-it", w: 162, h: 153, title: ["Software Development", "& IT Services"], family: "SWD" },
] as const;

function BookAService() {
  return (
    <section aria-labelledby="book-a-service" className="rounded-2xl border border-[#e6e9f1] bg-[#f9fafe] px-4 pb-4 pt-4 shadow-[0_1px_2px_rgb(16_40_80/0.04)] sm:px-[18px]">
      <header className="mb-3 flex items-center justify-between gap-3 px-0.5">
        <h2 id="book-a-service" className="text-[21px] font-bold tracking-[-0.01em] text-ink">Book a Service</h2>
        <Link href="/client/rfqs/new" className="group inline-flex items-center gap-2 text-[14.5px] font-medium text-[#2340d8] hover:underline">
          View All Services <ArrowRight size={18} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
        </Link>
      </header>
      <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {BOOK.map((s) => {
          const params = new URLSearchParams({ family: s.family, ...("q" in s ? { q: s.q } : {}) });
          return (
            <li key={s.img}>
              <Link href={`/client/rfqs/new?${params}`}
                className="group flex h-[66px] items-center gap-3 rounded-xl border border-[#e2e6ee] bg-gradient-to-b from-[#f9fafe] to-[#eaeefa] pl-2 pr-3 transition-[border-color,box-shadow] hover:border-[#c9d1e2] hover:shadow-[0_4px_14px_rgb(30_56_120/0.10)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2340d8]">
                <span aria-hidden className="grid h-[52px] w-[66px] shrink-0 place-items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/client/services/${s.img}.png`} alt="" width={s.w} height={s.h} decoding="async"
                    className="h-auto max-h-[52px] w-auto max-w-[66px] object-contain drop-shadow-[0_2px_2px_rgb(16_24_40/0.12)]" />
                </span>
                <span className="min-w-0 flex-1 text-[14px] font-semibold leading-[1.3] text-[#111318]">
                  {s.title.map((line) => <span key={line} className="block">{line}</span>)}
                  {"sub" in s && <span className="block text-[11.5px] font-normal leading-tight text-ink-2">{s.sub}</span>}
                </span>
                <ChevronRight size={18} strokeWidth={2.2} aria-hidden className="shrink-0 text-[#1c1f26] transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Due({ days }: { days: number }) {
  const label = days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : `Due in ${days} days`;
  return <Pill tone={days <= 7 ? "amber" : "blue"} className="col-start-2 h-8 justify-self-start px-3.5 text-sm">{label}</Pill>;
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

      <BookAService />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_1.4fr]">
        <Kpi href="/client/projects?status=active" icon={<ClipboardList size={24} strokeWidth={1.7} />} tint="bg-[#dee8fe] text-[#3a62c8]" value={fmtNumber(k.active)} label="Active Projects" />
        <Kpi href="/client/rfqs?status=open" icon={<FileText size={24} strokeWidth={1.7} />} tint="bg-[#dee8fe] text-[#3a62c8]" value={fmtNumber(k.open_rfqs)} label="Open RFQs" />
        <Kpi href="/client/quotations?status=sent" icon={<Layers size={24} strokeWidth={1.7} />} tint="bg-[#fbf0df] text-[#e08a1e]" value={fmtNumber(k.pending_quotes)} label="Pending Quotation" />
        <Kpi href="/client/history" icon={<CircleCheck size={24} strokeWidth={1.7} />} tint="bg-[#dfecf1] text-[#2f8a7a]" value={fmtNumber(k.completed)} label="Completed Projects" />
        <Kpi href="/client/invoices?status=open" icon={<FileCheck2 size={24} strokeWidth={1.7} />} tint="bg-[#e0e7f5] text-[#4a5d85]" value={fmtMoney(k.outstanding)} label="Outstanding Payments" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.78fr)_minmax(0,1fr)]">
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

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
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
                  <li key={u.id} className="grid grid-cols-[52px_minmax(0,1fr)] items-center gap-x-4 gap-y-2 border-t border-line px-6 py-3.5 first:border-t-0 sm:flex">
                    <span aria-hidden className="row-span-2 grid size-[52px] shrink-0 place-items-center self-start rounded-xl bg-[#f0f3fd] text-center leading-none sm:self-center">
                      <span><span className="block text-[19px] font-bold text-ink">{d.getUTCDate()}</span><span className="mt-0.5 block text-[13px] text-ink-2">{MONTH.format(d)}</span></span>
                    </span>
                    <span className="min-w-0 flex-1 leading-tight">
                      <Link href={`/client/projects/${u.id}`} className="block break-words text-[15px] font-semibold text-ink hover:underline sm:truncate">{u.title}</Link>
                      <span className="mt-0.5 block break-words text-[13px] text-ink-3 sm:truncate">{u.project_code} · {u.site_location ?? fmtDate(u.start_date)}</span>
                    </span>
                    <Due days={u.days} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

void Wallet;
