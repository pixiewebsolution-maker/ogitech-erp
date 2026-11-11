import Link from "next/link";
import { DataTable } from "@/components/ui/data-table";
import { Button, buttonClass, cn, Input, Panel, Select, StatusTag } from "@/components/ui/primitives";
import { fmtDate } from "@/lib/format";
import { categories, listAssets, PAGE, type AssetRow } from "../queries";
import { ASSET_STATUS, dueState } from "../schema";

export type EquipmentFilters = { q?: string; category?: string; status?: string; due?: string; view?: string; page?: string; region?: string };

const STATUS_FILTERS: [string, string][] = [
  ["active", "All active"], ["available", "Available"], ["assigned", "Allocated now"], ["under_calibration", "Under calibration"],
  ["under_maintenance", "Under maintenance"], ["out_of_service", "Out of service"], ["disposed", "Disposed / retired"],
];
const DUE_FILTERS: [string, string][] = [
  ["", "Any"], ["cal_overdue", "Calibration overdue"], ["cal_soon", "Calibration due soon"], ["insp_overdue", "Inspection overdue"],
  ["insp_soon", "Inspection due soon"], ["missing", "Certificate missing"],
];

export function DueCell({ row, warn = 30 }: { row: Pick<AssetRow, "calibration_due" | "next_inspection_due" | "requires_calibration" | "requires_inspection">; warn?: number }) {
  const parts: { k: string; s: ReturnType<typeof dueState>; date: string | null; required: boolean }[] = [
    { k: "Cal", s: dueState(row.calibration_due, warn), date: row.calibration_due, required: row.requires_calibration },
    { k: "Insp", s: dueState(row.next_inspection_due, warn), date: row.next_inspection_due, required: row.requires_inspection },
  ];
  const shown = parts.filter((p) => p.required);
  if (!shown.length) return <span className="text-ink-3">Not required</span>;
  return (
    <div className="space-y-1">
      {shown.map((p) => (
        <div key={p.k} className="flex items-center gap-2 whitespace-nowrap text-[13px]">
          <span className="w-8 text-ink-3">{p.k}</span>
          {p.s ? <StatusTag tone={p.s.tone}>{p.s.label}</StatusTag> : <StatusTag tone="reject">No certificate</StatusTag>}
          {p.date && <span className="text-ink-3">{fmtDate(p.date)}</span>}
        </div>
      ))}
    </div>
  );
}

/** Filter bar + table/card views + pagination. Region pages pass regionId; Head Office passes none and gets all regions. */
export async function EquipmentList({ userId, basePath, rowBase, regionId, filters, showRegion, lockedParams }: {
  userId: string; basePath: string; rowBase: (r: AssetRow) => string; regionId?: string | null; filters: EquipmentFilters; showRegion?: boolean; lockedParams?: Record<string, string>;
}) {
  const [{ rows, total, page }, cats] = await Promise.all([
    listAssets(userId, { regionId, q: filters.q, category: filters.category, status: filters.status, due: filters.due, page: Number(filters.page) || 1 }),
    categories(userId),
  ]);
  const view = filters.view === "cards" ? "cards" : "table";
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (over: Record<string, string>) => {
    const sp = new URLSearchParams(Object.entries({ ...lockedParams, ...filters, ...over }).filter(([, v]) => v) as [string, string][]);
    const s = sp.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  return (
    <>
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3 rounded-panel border border-line bg-surface p-4 shadow-panel">
        {Object.entries(lockedParams ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <input type="hidden" name="view" value={view} />
        <label className="min-w-[14rem] flex-1"><span className="label">Search</span>
          <Input name="q" defaultValue={filters.q ?? ""} placeholder="Equipment ID, name, serial or type" className="mt-1" /></label>
        <label className="w-52"><span className="label">Category</span>
          <Select name="category" defaultValue={filters.category ?? ""} className="mt-1">
            <option value="">All categories</option>
            {cats.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </Select></label>
        <label className="w-48"><span className="label">Status</span>
          <Select name="status" defaultValue={filters.status ?? "active"} className="mt-1">
            {STATUS_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select></label>
        <label className="w-52"><span className="label">Calibration / inspection</span>
          <Select name="due" defaultValue={filters.due ?? ""} className="mt-1">
            {DUE_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select></label>
        <Button type="submit" variant="primary">Apply</Button>
        <Link href={qs({ q: "", category: "", status: "", due: "", page: "" })} className={buttonClass("ghost")}>Clear</Link>
      </form>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2" aria-live="polite">{total} {total === 1 ? "item" : "items"}</p>
        <div role="group" aria-label="View" className="inline-flex overflow-hidden rounded-control border border-line-strong">
          {(["table", "cards"] as const).map((v) => (
            <Link key={v} href={qs({ view: v, page: "" })} aria-current={view === v ? "true" : undefined}
              className={cn("px-3.5 py-1.5 text-sm font-semibold capitalize", view === v ? "bg-ink text-white" : "bg-surface text-ink-2 hover:bg-sunken")}>{v}</Link>
          ))}
        </div>
      </div>

      {view === "table" ? (
        <Panel flush>
          <DataTable rows={rows} rowKey={(r) => r.id}
            empty={{ title: "No equipment found", message: filters.q || filters.category || filters.due || filters.status ? "Change the filters to see more." : "Register the first item to start the register." }}
            columns={[
              { key: "id", header: "Equipment ID", cell: (r) => <Link href={rowBase(r)} className="code whitespace-nowrap text-steel underline">{r.asset_tag}</Link> },
              { key: "n", header: "Equipment", cell: (r) => (<><span className="font-medium">{r.name}</span><span className="block text-[13px] text-ink-3">{r.category_name}{r.serial_no ? ` · S/N ${r.serial_no}` : ""}</span></>) },
              ...(showRegion ? [{ key: "rg", header: "Region", cell: (r: AssetRow) => <span className="code">{r.region_code}</span> }] : []),
              { key: "b", header: "City", className: "text-ink-2", cell: (r) => r.branch },
              { key: "s", header: "Status", cell: (r) => (
                <span className="flex flex-col items-start gap-1">
                  <StatusTag tone={ASSET_STATUS[r.status].tone}>{ASSET_STATUS[r.status].label}</StatusTag>
                  {r.allocated_now && <span className="text-[13px] text-ink-3">On a project today</span>}
                </span>) },
              { key: "d", header: "Calibration / inspection", cell: (r) => <DueCell row={r} /> },
            ]} />
        </Panel>
      ) : rows.length === 0 ? (
        <Panel flush><div className="px-6 py-10 text-center text-sm text-ink-2">No equipment found.</div></Panel>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col rounded-panel border border-line bg-surface p-4 shadow-panel">
              <div className="flex items-start justify-between gap-3">
                <Link href={rowBase(r)} className="code text-steel underline">{r.asset_tag}</Link>
                <StatusTag tone={ASSET_STATUS[r.status].tone}>{ASSET_STATUS[r.status].label}</StatusTag>
              </div>
              <p className="mt-2 font-semibold leading-snug text-ink">{r.name}</p>
              <p className="text-[13px] text-ink-3">{r.category_name}{showRegion ? ` · ${r.region_code}` : ""} · {r.branch}</p>
              {(r.manufacturer || r.model) && <p className="mt-1 text-[13px] text-ink-2">{[r.manufacturer, r.model].filter(Boolean).join(" ")}{r.serial_no ? ` · S/N ${r.serial_no}` : ""}</p>}
              <div className="mt-3 border-t border-line pt-3"><DueCell row={r} /></div>
              {r.custodian && <p className="mt-3 text-[13px] text-ink-3">Custodian: <span className="text-ink-2">{r.custodian}</span></p>}
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
          <span className="text-ink-2">Page {page} of {pages}</span>
          <span className="flex gap-2">
            {page > 1 && <Link className={buttonClass("secondary")} href={qs({ page: String(page - 1) })}>Previous</Link>}
            {page < pages && <Link className={buttonClass("secondary")} href={qs({ page: String(page + 1) })}>Next</Link>}
          </span>
        </nav>
      )}
    </>
  );
}
