import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { availabilityBoard, regionTasks } from "@/modules/crews/queries";
import { TASK_STATUS } from "@/modules/crews/schema";
import { DataTable } from "@/components/ui/data-table";
import { buttonClass, cn, PageHeader, Panel, StatStrip, StatusTag } from "@/components/ui/primitives";
import { fmtDate, todayRiyadh } from "@/lib/format";

export const metadata: Metadata = { title: "Crews and availability" };
export const dynamic = "force-dynamic";

const DAYS = 14;
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
const TINTS = ["bg-steel-soft text-steel", "bg-watch-soft text-watch", "bg-ok-soft text-ok", "bg-restrict-soft text-restrict"];
const tint = (id: string) => TINTS[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % TINTS.length];

export default async function Availability({ params, searchParams }: { params: Promise<{ regionCode: string }>; searchParams: Promise<{ from?: string }> }) {
  const { regionCode } = await params;
  const sp = await searchParams;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region || !ctx.can("project.read", region.id) || !ctx.can("crew.manage", region.id)) notFound();
  const today = todayRiyadh();
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : today;
  const [{ dates, board }, tasks] = await Promise.all([availabilityBoard(ctx.userId, region.id, from, DAYS), regionTasks(ctx.userId, region.id)]);
  const busyToday = board.filter((r) => r.cells[dates.indexOf(today)] !== undefined && r.cells[dates.indexOf(today)] !== null).length;
  const away = board.filter((r) => r.status !== "active").length;
  const free = board.length - busyToday - away;
  const overdue = tasks.filter((t) => t.due_on && t.due_on < today).length;
  const base = `/r/${region.code}/crews`;
  const dow = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
  const dm = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });

  return (
    <>
      <PageHeader title="Crews and availability" description={`${region.name}. Who is on which project over the next two weeks, and who is free. Crews are built on each project’s page.`} />
      <StatStrip stats={[
        { label: "People", value: board.length },
        { label: "On a project today", value: busyToday },
        { label: "Free today", value: Math.max(0, free), tone: "ok" },
        { label: "On leave / suspended", value: away, tone: away ? "watch" : undefined },
        { label: "Open tasks", value: tasks.length, hint: overdue ? `${overdue} overdue` : undefined, tone: overdue ? "reject" : undefined },
      ]} />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">{fmtDate(dates[0])} to {fmtDate(dates[DAYS - 1])}</p>
        <nav aria-label="Period" className="flex gap-2">
          <Link className={buttonClass("secondary")} href={`${base}?from=${addDays(from, -7)}`}>Earlier</Link>
          <Link className={buttonClass("secondary")} href={base}>Today</Link>
          <Link className={buttonClass("secondary")} href={`${base}?from=${addDays(from, 7)}`}>Later</Link>
        </nav>
      </div>
      <Panel flush className="mb-6">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-line bg-sunken">
                <th scope="col" className="label sticky left-0 z-10 min-w-48 bg-sunken px-4 py-2.5">Person</th>
                {dates.map((d) => (
                  <th key={d} scope="col" className={cn("label min-w-[4.25rem] px-1 py-2 text-center", d === today && "text-steel")}>
                    {dow.format(new Date(d))}<span className="block font-normal normal-case tracking-normal">{dm.format(new Date(d))}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {board.map((r) => (
                <tr key={r.id} className="border-b border-line last:border-0">
                  <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-2 text-left font-normal">
                    <span className="block font-medium text-ink">{r.name}</span><span className="block text-ink-3">{r.designation}{r.status !== "active" && ` · ${r.status.replace("_", " ")}`}</span>
                  </th>
                  {r.cells.map((c, i) => (
                    <td key={i} className={cn("p-0.5 text-center align-middle", dates[i] === today && "bg-steel-soft/30")}>
                      {r.status !== "active" ? <span className="block rounded-[3px] bg-sunken px-1 py-1.5 text-[11px] text-ink-3">away</span>
                        : c ? <Link href={`/r/${region.code}/projects/${c.project_id}`} title={`${c.code} · ${c.role}`} className={cn("block rounded-[3px] px-1 py-1.5 text-[11px] font-semibold leading-tight hover:underline", tint(c.project_id))}>{c.code.slice(0, 7)}<span className="block font-normal opacity-80">#{c.code.split("-").pop()}</span></Link>
                        : <span className="block py-1.5 text-ink-3" aria-label="free">·</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Open tasks" flush>
        <DataTable rows={tasks} rowKey={(t) => t.id} empty={{ title: "No open tasks", message: "Assign tasks from a project page." }}
          columns={[
            { key: "t", header: "Task", cell: (t) => <span className="font-medium">{t.title}</span> },
            { key: "p", header: "Project", cell: (t) => <Link href={`/r/${region.code}/projects/${t.project_id}`} className="code text-steel underline">{t.project_code}</Link> },
            { key: "a", header: "Assigned to", className: "text-ink-2", cell: (t) => t.assignee },
            { key: "d", header: "Due", className: "whitespace-nowrap", cell: (t) => (t.due_on ? <span className={t.due_on < today ? "font-semibold text-reject" : "text-ink-2"}>{fmtDate(t.due_on)}</span> : "—") },
            { key: "s", header: "Status", cell: (t) => <StatusTag tone={TASK_STATUS[t.status].tone}>{TASK_STATUS[t.status].label}</StatusTag> },
          ]} />
      </Panel>
    </>
  );
}
