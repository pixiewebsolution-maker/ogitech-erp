import "server-only";
import { withUser } from "@/lib/db";

export const PAGE = 24;

const WARN_SQL = `coalesce((select (value #>> '{}')::int from settings where key = $K and region_id is null), 30)`;

export type AssetRow = {
  id: string; asset_tag: string; qr_token: string; name: string; status: string; condition: string; serial_no: string | null; manufacturer: string | null; model: string | null;
  quantity: number; category_code: string; category_name: string; type_name: string; region_code: string; branch: string; custodian: string | null;
  calibration_due: string | null; next_inspection_due: string | null; requires_calibration: boolean; requires_inspection: boolean; allocated_now: boolean; photo_file_id: string | null;
};

const ROW_SQL = `
  select a.id, a.asset_tag, a.qr_token, a.name, a.status, a.condition, a.serial_no, a.manufacturer, a.model, a.quantity,
         c.code as category_code, c.name as category_name, t.name as type_name, rg.code as region_code, b.name as branch,
         e.full_name as custodian, a.calibration_due::text, a.next_inspection_due::text, t.requires_calibration, t.requires_inspection, a.photo_file_id,
         exists (select 1 from asset_reservations r where r.asset_id = a.id and r.released_at is null and r.period @> current_date) as allocated_now
    from assets a join equipment_types t on t.id = a.type_id join equipment_categories c on c.id = t.category_id
    join regions rg on rg.id = a.region_id join branches b on b.id = a.branch_id left join employees e on e.id = a.custodian_employee_id`;

export type AssetFilters = { regionId?: string | null; q?: string; category?: string; status?: string; due?: string; page?: number; limit?: number; ids?: string[] };

export async function listAssets(userId: string, f: AssetFilters) {
  return withUser(userId, async (tx) => {
    const where: string[] = []; const p: unknown[] = [];
    const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replaceAll("?", `$${p.length}`)); };
    if (f.regionId) add("a.region_id = ?", f.regionId);
    if (f.ids?.length) add("a.id = any(?::uuid[])", f.ids);
    if (f.category) add("c.code = ?", f.category);
    if (f.status === "active") where.push("a.status <> 'disposed'");
    else if (f.status === "assigned") where.push("exists (select 1 from asset_reservations r where r.asset_id = a.id and r.released_at is null and r.period @> current_date)");
    else if (f.status) add("a.status = ?", f.status);
    else where.push("a.status <> 'disposed'");
    if (f.q?.trim()) add("(a.name ilike ? or a.asset_tag ilike ? or a.serial_no ilike ? or t.name ilike ?)", `%${f.q.trim().replace(/[%_]/g, "")}%`);
    const cal = WARN_SQL.replace("$K", "'alerts.calibration_warning_days'"); const ins = WARN_SQL.replace("$K", "'alerts.inspection_warning_days'");
    if (f.due === "cal_overdue") where.push("t.requires_calibration and a.calibration_due < current_date");
    if (f.due === "cal_soon") where.push(`t.requires_calibration and a.calibration_due >= current_date and a.calibration_due <= current_date + ${cal}`);
    if (f.due === "insp_overdue") where.push("t.requires_inspection and a.next_inspection_due < current_date");
    if (f.due === "insp_soon") where.push(`t.requires_inspection and a.next_inspection_due >= current_date and a.next_inspection_due <= current_date + ${ins}`);
    if (f.due === "missing") where.push("((t.requires_calibration and a.calibration_due is null) or (t.requires_inspection and a.next_inspection_due is null))");
    const w = where.length ? "where " + where.join(" and ") : "";
    const limit = f.limit ?? PAGE; const page = Math.max(1, f.page ?? 1);
    const total = await tx.one<{ n: string }>(`select count(*)::text as n from assets a join equipment_types t on t.id = a.type_id join equipment_categories c on c.id = t.category_id ${w}`, p);
    const rows = await tx.rows<AssetRow>(`${ROW_SQL} ${w} order by a.region_id, c.sort_order, a.asset_tag limit ${limit} offset ${(page - 1) * limit}`, p);
    return { rows, total: Number(total!.n), page };
  });
}

export type Kpis = { total: number; available: number; assigned: number; under_inspection: number; under_calibration: number; under_maintenance: number; out_of_service: number; cal_overdue: number; cal_soon: number; insp_overdue: number; insp_soon: number; missing: number };

export async function equipmentKpis(userId: string, regionId?: string | null): Promise<Kpis> {
  return withUser(userId, async (tx) => {
    const cal = WARN_SQL.replace("$K", "'alerts.calibration_warning_days'"); const ins = WARN_SQL.replace("$K", "'alerts.inspection_warning_days'");
    const r = await tx.one<Record<keyof Kpis, string>>(
      `select count(*) filter (where a.status <> 'disposed')::text as total,
              count(*) filter (where a.status = 'available')::text as available,
              count(*) filter (where a.status <> 'disposed' and exists (select 1 from asset_reservations r where r.asset_id = a.id and r.released_at is null and r.period @> current_date))::text as assigned,
              count(*) filter (where a.status <> 'disposed' and exists (select 1 from asset_maintenance m where m.asset_id = a.id and m.status = 'open' and m.kind = 'inspection'))::text as under_inspection,
              count(*) filter (where a.status = 'under_calibration')::text as under_calibration,
              count(*) filter (where a.status = 'under_maintenance')::text as under_maintenance,
              count(*) filter (where a.status = 'out_of_service')::text as out_of_service,
              count(*) filter (where a.status <> 'disposed' and t.requires_calibration and a.calibration_due < current_date)::text as cal_overdue,
              count(*) filter (where a.status <> 'disposed' and t.requires_calibration and a.calibration_due >= current_date and a.calibration_due <= current_date + ${cal})::text as cal_soon,
              count(*) filter (where a.status <> 'disposed' and t.requires_inspection and a.next_inspection_due < current_date)::text as insp_overdue,
              count(*) filter (where a.status <> 'disposed' and t.requires_inspection and a.next_inspection_due >= current_date and a.next_inspection_due <= current_date + ${ins})::text as insp_soon,
              count(*) filter (where a.status <> 'disposed' and ((t.requires_calibration and a.calibration_due is null) or (t.requires_inspection and a.next_inspection_due is null)))::text as missing
         from assets a join equipment_types t on t.id = a.type_id where ($1::uuid is null or a.region_id = $1)`, [regionId ?? null]);
    return Object.fromEntries(Object.entries(r!).map(([k, v]) => [k, Number(v)])) as Kpis;
  });
}

export async function regionComparison(userId: string) {
  return withUser(userId, (tx) => tx.rows<{ code: string; name: string; total: string; available: string; calibration: string; maintenance: string; out: string; overdue: string }>(
    `select rg.code, rg.name,
            count(a.id) filter (where a.status <> 'disposed')::text as total,
            count(a.id) filter (where a.status = 'available')::text as available,
            count(a.id) filter (where a.status = 'under_calibration')::text as calibration,
            count(a.id) filter (where a.status = 'under_maintenance')::text as maintenance,
            count(a.id) filter (where a.status = 'out_of_service')::text as out,
            count(a.id) filter (where a.status <> 'disposed' and ((t.requires_calibration and a.calibration_due < current_date) or (t.requires_inspection and a.next_inspection_due < current_date)))::text as overdue
       from regions rg left join assets a on a.region_id = rg.id left join equipment_types t on t.id = a.type_id group by rg.id order by rg.sort_order`));
}

export type FormOptions = {
  types: { id: string; name: string; category_code: string; category_name: string; requires_calibration: boolean; requires_inspection: boolean; tracking_mode: string }[];
  branches: { id: string; name: string }[];
  employees: { id: string; name: string }[];
};

export async function assetFormOptions(userId: string, regionId: string): Promise<FormOptions> {
  return withUser(userId, async (tx) => ({
    types: await tx.rows(`select t.id, t.name, c.code as category_code, c.name as category_name, t.requires_calibration, t.requires_inspection, t.tracking_mode
                            from equipment_types t join equipment_categories c on c.id = t.category_id where t.is_active order by c.sort_order, t.sort_order`),
    branches: await tx.rows(`select id, name from branches where region_id = $1 and is_active order by name`, [regionId]),
    employees: await tx.rows(`select id, full_name || ' (' || employee_no || ')' as name from employees where region_id = $1 and status in ('active','on_leave') order by full_name`, [regionId]),
  }));
}

export async function categories(userId: string) {
  return withUser(userId, (tx) => tx.rows<{ code: string; name: string }>(`select code, name from equipment_categories order by sort_order`));
}

export type AssetDetail = {
  a: AssetRow & {
    region_id: string; branch_id: string; type_id: string; qr_token: string; purchase_date: string | null; supplier: string | null; purchase_cost: string | null;
    custodian_employee_id: string | null; notes: string | null; last_calibration_on: string | null; last_inspection_on: string | null; region_name: string;
    interval_days: number; tracking_mode: string; created_at: Date;
  };
  certs: { id: string; kind: string; cert_number: string | null; issued_on: string; expires_on: string; issuer: string | null; file_id: string | null; original_name: string | null }[];
  maintenance: { id: string; kind: string; status: string; opened_on: string; closed_on: string | null; cost: string | null; vendor: string | null; description: string }[];
  history: { id: string; from_status: string | null; to_status: string; at: Date; by_name: string | null }[];
  reservations: { id: string; project_id: string; project_code: string; project_title: string; from: string; to: string; released_at: Date | null }[];
  transfers: { id: string; status: string; from_region: string; to_region: string; reason: string | null; requested_at: Date; decision_note: string | null }[];
  warnCal: number; warnInsp: number;
};

export async function getAsset(userId: string, id: string): Promise<AssetDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withUser(userId, async (tx) => {
    const a = await tx.one<AssetDetail["a"]>(
      `${ROW_SQL.replace("a.photo_file_id,", "a.photo_file_id, a.region_id, a.branch_id, a.type_id, a.purchase_date::text, a.supplier, a.purchase_cost::text, a.custodian_employee_id, a.notes, a.last_calibration_on::text, a.last_inspection_on::text, rg.name as region_name, t.interval_days, t.tracking_mode, a.created_at,")} where a.id = $1`, [id]);
    if (!a) return null;
    const certs = await tx.rows<AssetDetail["certs"][number]>(
      `select c.id, c.kind, c.cert_number, c.issued_on::text, c.expires_on::text, c.issuer, c.file_id, f.original_name from asset_certificates c left join files f on f.id = c.file_id where c.asset_id = $1 order by c.expires_on desc`, [id]);
    const maintenance = await tx.rows<AssetDetail["maintenance"][number]>(
      `select id, kind, status, opened_on::text, closed_on::text, cost::text, vendor, description from asset_maintenance where asset_id = $1 order by opened_on desc, created_at desc`, [id]);
    const history = await tx.rows<AssetDetail["history"][number]>(
      `select h.id::text, h.from_status, h.to_status, h.at, p.full_name as by_name from asset_status_history h left join profiles p on p.user_id = h.by_user where h.asset_id = $1 order by h.id desc limit 15`, [id]);
    const reservations = await tx.rows<AssetDetail["reservations"][number]>(
      `select r.id, r.project_id, p.project_code, p.title as project_title, lower(r.period)::text as "from", (upper(r.period) - 1)::text as "to", r.released_at
         from asset_reservations r join projects p on p.id = r.project_id where r.asset_id = $1 order by lower(r.period) desc limit 15`, [id]);
    const transfers = await tx.rows<AssetDetail["transfers"][number]>(
      `select t.id, t.status, t.from_region_name as from_region, t.to_region_name as to_region, t.reason, t.requested_at, t.decision_note
         from asset_transfers t where t.asset_id = $1 order by t.requested_at desc`, [id]);
    const w = await tx.one<{ cal: number; insp: number }>(
      `select ${WARN_SQL.replace("$K", "'alerts.calibration_warning_days'")} as cal, ${WARN_SQL.replace("$K", "'alerts.inspection_warning_days'")} as insp`);
    return { a, certs, maintenance, history, reservations, transfers, warnCal: w!.cal, warnInsp: w!.insp };
  });
}

export async function projectAllocations(userId: string, projectId: string) {
  return withUser(userId, async (tx) => ({
    rows: await tx.rows<{ id: string; asset_id: string; asset_tag: string; name: string; type_name: string; from: string; to: string; released_at: Date | null }>(
      `select r.id, a.id as asset_id, a.asset_tag, a.name, t.name as type_name, lower(r.period)::text as "from", (upper(r.period) - 1)::text as "to", r.released_at
         from asset_reservations r join assets a on a.id = r.asset_id join equipment_types t on t.id = a.type_id where r.project_id = $1 order by lower(r.period)`, [projectId]),
    available: await tx.rows<{ id: string; label: string }>(
      `select a.id, a.asset_tag || ' · ' || a.name || coalesce(' (' || a.serial_no || ')', '') as label
         from assets a join projects p on p.region_id = a.region_id join equipment_types t on t.id = a.type_id
        where p.id = $1 and a.status = 'available'
          and not (t.requires_calibration and (a.calibration_due is null or a.calibration_due < current_date))
          and not (t.requires_inspection and (a.next_inspection_due is null or a.next_inspection_due < current_date))
          and not exists (select 1 from asset_reservations r where r.asset_id = a.id and r.project_id = p.id and r.released_at is null)
        order by a.asset_tag`, [projectId]),
  }));
}

export async function utilisation(userId: string, f: { regionId?: string | null; from: string; to: string }) {
  return withUser(userId, (tx) => tx.rows<{ id: string; asset_tag: string; name: string; type_name: string; region_code: string; days: number; jobs: number }>(
    `select a.id, a.asset_tag, a.name, t.name as type_name, rg.code as region_code,
            -- least()/greatest() ignore NULLs in Postgres, so an item with no allocation must be excluded explicitly or it would count the whole period.
            coalesce(sum(case when r.id is null then 0 else greatest(0, least(upper(r.period), $3::date + 1) - greatest(lower(r.period), $2::date)) end), 0)::int as days,
            count(r.id) filter (where r.period && daterange($2::date, $3::date + 1))::int as jobs
       from assets a join equipment_types t on t.id = a.type_id join regions rg on rg.id = a.region_id
       left join asset_reservations r on r.asset_id = a.id and r.released_at is null
      where a.status <> 'disposed' and ($1::uuid is null or a.region_id = $1)
      group by a.id, t.name, rg.code order by days desc, a.asset_tag`, [f.regionId ?? null, f.from, f.to]));
}

export async function listTransfers(userId: string, f: { status?: string; regionId?: string }) {
  return withUser(userId, (tx) => tx.rows<{ id: string; asset_id: string; asset_tag: string; name: string; status: string; from_code: string; to_code: string; from_region_id: string; to_region_id: string; reason: string | null; requested_at: Date; decision_note: string | null }>(
    // Uses the transfer's own snapshot of tag and name: the receiving region cannot read the asset until it arrives.
    `select t.id, t.asset_id, t.asset_tag, t.asset_name as name, t.status, t.from_region_code as from_code, t.to_region_code as to_code, t.from_region_id, t.to_region_id, t.reason, t.requested_at, t.decision_note
       from asset_transfers t
      where ($1::text is null or t.status = $1) and ($2::uuid is null or t.from_region_id = $2 or t.to_region_id = $2)
      order by (t.status in ('requested','approved')) desc, t.requested_at desc limit 100`, [f.status ?? null, f.regionId ?? null]));
}

/** Every active region, for choosing where to send an item. A region cannot read other regions' rows, so this goes through a directory function. */
export async function transferTargets(userId: string) {
  return withUser(userId, (tx) => tx.rows<{ id: string; code: string; name: string }>(`select id, code, name from app.region_directory()`));
}

export async function catalogue(userId: string) {
  return withUser(userId, (tx) => tx.rows<{ cat_code: string; cat_name: string; id: string; name: string; requires_calibration: boolean; requires_inspection: boolean; interval_days: number; tracking_mode: string; assets: string }>(
    `select c.code as cat_code, c.name as cat_name, t.id, t.name, t.requires_calibration, t.requires_inspection, t.interval_days, t.tracking_mode,
            (select count(*) from assets a where a.type_id = t.id and a.status <> 'disposed')::text as assets
       from equipment_types t join equipment_categories c on c.id = t.category_id order by c.sort_order, t.sort_order`));
}

/** Resolves a scanned QR token to the asset the caller may see (RLS decides). */
export async function assetByToken(userId: string, token: string) {
  if (!/^[0-9a-f]{24}$/.test(token)) return null;
  return withUser(userId, (tx) => tx.one<{ id: string; region_code: string }>(
    `select a.id, rg.code as region_code from assets a join regions rg on rg.id = a.region_id where a.qr_token = $1`, [token])) ?? null;
}
