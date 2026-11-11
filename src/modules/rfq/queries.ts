import "server-only";
import { withUser } from "@/lib/db";
import { OPEN_STATUSES } from "./schema";

export type RfqRow = {
  id: string; rfq_no: string; title: string; status: string; site_location: string | null; submitted_at: Date;
  required_by: string | null; services: string[]; client_name: string; region_code: string | null; kind: string;
};

const ROW_SQL = `
  select r.id, r.rfq_no, r.title, r.status, r.site_location, r.submitted_at, r.required_by::text,
         coalesce((select array_agg(rs.service_code order by rs.service_code) from rfq_services rs where rs.rfq_id = r.id), '{}') as services,
         c.name as client_name, rg.code as region_code, r.kind
    from rfqs r join clients c on c.id = r.client_id left join regions rg on rg.id = r.assigned_region_id`;

export const PAGE = 20;

export async function listRfqs(userId: string, f: { q?: string; status?: string; page?: number; clientId?: string; kind?: string }) {
  return withUser(userId, async (tx) => {
    const where: string[] = [];
    const p: unknown[] = [];
    const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replace("?", `$${p.length}`)); };
    if (f.clientId) add("r.client_id = ?", f.clientId);
    if (f.kind) add("r.kind = ?", f.kind);
    if (f.status === "open") where.push(`r.status in (${OPEN_STATUSES.map((s) => `'${s}'`).join(",")})`);
    else if (f.status) add("r.status = ?", f.status);
    if (f.q?.trim()) add("(r.title ilike ? or r.rfq_no ilike ? or c.name ilike ?)", `%${f.q.trim().replace(/[%_]/g, "")}%`);
    const w = where.length ? "where " + where.join(" and ") : "";
    const page = Math.max(1, f.page ?? 1);
    const total = await tx.one<{ n: string }>(`select count(*)::text as n from rfqs r join clients c on c.id = r.client_id ${w}`, p);
    const rows = await tx.rows<RfqRow>(`${ROW_SQL} ${w} order by r.submitted_at desc limit ${PAGE} offset ${(page - 1) * PAGE}`, p);
    return { rows, total: Number(total!.n), page };
  });
}

export type RfqDetail = {
  r: {
    id: string; rfq_no: string; title: string; description: string | null; site_location: string | null; required_by: string | null;
    status: string; status_note: string | null; submitted_at: Date; client_id: string; client_name: string; client_no: string;
    region_id: string | null; region_name: string | null; manager_name: string | null; submitted_by_name: string | null;
  };
  services: { code: string; name: string; category: string }[];
  attachments: { file_id: string; original_name: string; size_bytes: string; mime: string; created_at: Date }[];
  events: { id: string; at: Date; to_status: string; note: string | null; actor: string | null }[];
};

export async function getRfq(userId: string, id: string): Promise<RfqDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withUser(userId, async (tx) => {
    const r = await tx.one<RfqDetail["r"]>(
      `select r.id, r.rfq_no, r.title, r.description, r.site_location, r.required_by::text, r.status, r.status_note, r.submitted_at,
              r.client_id, c.name as client_name, c.client_no, r.assigned_region_id as region_id, rg.name as region_name,
              m.full_name as manager_name, sp.full_name as submitted_by_name
         from rfqs r join clients c on c.id = r.client_id
         left join regions rg on rg.id = r.assigned_region_id left join employees m on m.id = r.assigned_manager_id
         left join profiles sp on sp.user_id = r.submitted_by where r.id = $1`, [id]);
    if (!r) return null;
    const services = await tx.rows<RfqDetail["services"][number]>(
      `select s.code, s.name, s.category from rfq_services rs join services s on s.code = rs.service_code where rs.rfq_id = $1 order by s.code`, [id]);
    const attachments = await tx.rows<RfqDetail["attachments"][number]>(
      `select a.file_id, f.original_name, f.size_bytes::text, f.mime, a.created_at from rfq_attachments a join files f on f.id = a.file_id
        where a.rfq_id = $1 order by a.created_at`, [id]);
    const events = await tx.rows<RfqDetail["events"][number]>(
      `select e.id::text, e.at, e.to_status, e.note, p.full_name as actor from rfq_events e left join profiles p on p.user_id = e.actor_user_id
        where e.rfq_id = $1 order by e.id`, [id]);
    return { r, services, attachments, events };
  });
}

export async function clientDashboard(userId: string, clientId: string) {
  return withUser(userId, async (tx) => {
    const counts = await tx.one<{ total: string; open: string; review: string; estimating: string; quoted: string; closed: string }>(
      `select count(*)::text as total,
              count(*) filter (where status in ('submitted','under_review','assigned','in_estimation','quoted'))::text as open,
              count(*) filter (where status in ('submitted','under_review'))::text as review,
              count(*) filter (where status in ('assigned','in_estimation'))::text as estimating,
              count(*) filter (where status = 'quoted')::text as quoted,
              count(*) filter (where status in ('accepted','declined','cancelled'))::text as closed
         from rfqs where client_id = $1`, [clientId]);
    const recent = await tx.rows<RfqRow>(`${ROW_SQL} where r.client_id = $1 order by r.submitted_at desc limit 5`, [clientId]);
    const docs = await tx.rows<{ file_id: string; original_name: string; size_bytes: string; mime: string; created_at: Date; rfq_no: string }>(
      `select a.file_id, f.original_name, f.size_bytes::text, f.mime, a.created_at, r.rfq_no
         from rfq_attachments a join files f on f.id = a.file_id join rfqs r on r.id = a.rfq_id
        where r.client_id = $1 order by a.created_at desc limit 4`, [clientId]);
    const unread = await tx.one<{ n: string }>(`select count(*)::text as n from notifications where user_id = $1 and read_at is null`, [userId]);
    const support = await tx.one<{ value: { email?: string; phone?: string } }>(`select value from settings where key = 'company.profile' and region_id is null`);
    return { counts: counts!, recent, docs, unread: Number(unread!.n), support: support?.value ?? {} };
  });
}

export async function clientShellData(userId: string, clientId: string) {
  return withUser(userId, async (tx) => {
    const open = await tx.one<{ n: string }>(
      `select count(*)::text as n from rfqs where client_id = $1 and status in ('submitted','under_review','assigned','in_estimation','quoted')`, [clientId]);
    const unread = await tx.one<{ n: string }>(`select count(*)::text as n from notifications where user_id = $1 and read_at is null`, [userId]);
    const support = await tx.one<{ value: { email?: string; phone?: string } }>(`select value from settings where key = 'company.profile' and region_id is null`);
    return { openRfqs: Number(open!.n), unread: Number(unread!.n), support: support?.value ?? {} };
  });
}

export async function serviceCatalogue(userId: string) {
  return withUser(userId, (tx) => tx.rows<{ code: string; name: string; category: string; family: string; family_name: string }>(
    `select s.code, s.name, s.category, s.family, f.name as family_name
       from services s join service_families f on f.prefix = s.family where s.is_active order by f.sort_order, s.sort_order`));
}
