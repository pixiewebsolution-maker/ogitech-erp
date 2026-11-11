import Link from "next/link";
import { DataTable } from "@/components/ui/data-table";
import { Button, buttonClass, Input, Panel } from "@/components/ui/primitives";
import { fmtDate, todayRiyadh } from "@/lib/format";
import { utilisation } from "../queries";

const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
const ok = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

/** Days each item was allocated to projects within a period. Idle equipment is just as important to see as busy equipment. */
export async function UtilisationReport({ userId, regionId, basePath, sp, showRegion, rowBase }: {
  userId: string; regionId?: string | null; basePath: string; sp: { from?: string; to?: string }; showRegion?: boolean; rowBase: (r: { id: string; region_code: string }) => string;
}) {
  const to = ok(sp.to) ?? todayRiyadh();
  const from = ok(sp.from) ?? addDays(to, -89);
  const span = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1);
  const rows = from <= to ? await utilisation(userId, { regionId, from, to }) : [];
  const used = rows.filter((r) => r.days > 0).length;
  const avg = rows.length ? Math.round((rows.reduce((s, r) => s + Math.min(r.days, span), 0) / (rows.length * span)) * 100) : 0;
  return (
    <>
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3 rounded-panel border border-line bg-surface p-4 shadow-panel">
        <label className="w-44"><span className="label">From</span><Input type="date" name="from" defaultValue={from} className="mt-1" /></label>
        <label className="w-44"><span className="label">To</span><Input type="date" name="to" defaultValue={to} className="mt-1" /></label>
        <Button type="submit" variant="primary">Apply</Button>
        <Link href={basePath} className={buttonClass("ghost")}>Last 90 days</Link>
      </form>
      {from > to ? <p className="text-sm text-reject">The end date is before the start date.</p> : (
        <>
          <p className="mb-3 text-sm text-ink-2">{fmtDate(from)} to {fmtDate(to)} ({span} days) · {used} of {rows.length} items used · average utilisation {avg}%</p>
          <Panel flush>
            <DataTable rows={rows} rowKey={(r) => r.id} empty={{ title: "No equipment in the register" }}
              columns={[
                { key: "id", header: "Equipment ID", cell: (r) => <Link href={rowBase(r)} className="code text-steel underline">{r.asset_tag}</Link> },
                { key: "n", header: "Equipment", cell: (r) => (<><span className="font-medium">{r.name}</span><span className="block text-[13px] text-ink-3">{r.type_name}</span></>) },
                ...(showRegion ? [{ key: "rg", header: "Region", cell: (r: typeof rows[number]) => <span className="code">{r.region_code}</span> }] : []),
                { key: "j", header: "Projects", align: "right", cell: (r) => r.jobs },
                { key: "d", header: "Days allocated", align: "right", cell: (r) => Math.min(r.days, span) },
                { key: "u", header: "Utilisation", cell: (r) => {
                  const pct = Math.min(100, Math.round((r.days / span) * 100));
                  return (
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-28 overflow-hidden rounded-full bg-sunken" aria-hidden><span className="block h-full bg-steel" style={{ width: `${pct}%` }} /></span>
                      <span className="w-10 text-right text-[13px] tabular-nums">{pct}%</span>
                    </span>);
                } },
              ]} />
          </Panel>
        </>
      )}
    </>
  );
}
