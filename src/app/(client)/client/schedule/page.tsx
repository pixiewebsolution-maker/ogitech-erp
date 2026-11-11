import type { Metadata } from "next";
import Link from "next/link";
import { Calendar } from "lucide-react";
import { requireContext } from "@/lib/session";
import { withUser } from "@/lib/db";
import { fmtDate } from "@/lib/format";
import { Card, ClientHeading, Empty, Pill } from "@/components/client/parts";

export const metadata: Metadata = { title: "Upcoming Services" };
export const dynamic = "force-dynamic";

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });

export default async function ClientSchedule() {
  const ctx = await requireContext();
  const rows = await withUser(ctx.userId, (tx) => tx.rows<{ id: string; title: string; project_code: string; site_location: string | null; status: string; start_date: string; end_date: string | null; days: number }>(
    `select id, title, project_code, site_location, status, start_date::text, end_date::text, (start_date - current_date)::int as days
       from projects where client_id = $1 and status in ('planning','in_progress','on_hold') and (start_date >= current_date or status = 'in_progress') and start_date is not null
      order by start_date`, [ctx.client!.id]));
  return (
    <>
      <ClientHeading title="Upcoming Services" description="Planned and running work for your projects, in date order." />
      <Card icon={<Calendar size={24} strokeWidth={1.7} />} title="Schedule" flush>
        {rows.length === 0 ? <Empty title="Nothing scheduled">Planned service dates appear here as soon as our regional team schedules your work.</Empty> : (
          <ul>
            {rows.map((r) => {
              const d = new Date(r.start_date + "T00:00:00Z");
              const running = r.status === "in_progress";
              return (
                <li key={r.id} className="flex items-center gap-4 border-t border-line px-6 py-4 first:border-t-0">
                  <span aria-hidden className="grid size-[52px] shrink-0 place-items-center rounded-xl bg-[#f0f3fd] text-center leading-none"><span><span className="block text-[19px] font-bold text-ink">{d.getUTCDate()}</span><span className="mt-0.5 block text-[13px] text-ink-2">{MONTH.format(d)}</span></span></span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <Link href={`/client/projects/${r.id}`} className="block truncate text-[15px] font-semibold text-ink hover:underline">{r.title}</Link>
                    <span className="mt-0.5 block truncate text-[13px] text-ink-3">{r.project_code} · {r.site_location ?? "—"}{r.end_date ? ` · until ${fmtDate(r.end_date)}` : ""}</span>
                  </span>
                  {running ? <Pill tone="blue" className="h-8 text-sm">In progress</Pill> : <Pill tone={r.days <= 7 ? "amber" : "blue"} className="h-8 text-sm">{r.days === 0 ? "Starts today" : r.days === 1 ? "Starts tomorrow" : `Starts in ${r.days} days`}</Pill>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
