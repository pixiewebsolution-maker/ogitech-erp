import "server-only";
import { withUser } from "@/lib/db";

export const PAGE = 20;

/* ------------------------------------------------------------------ quotations */
export type QuoteRow = {
  id: string; quote_no: string; version: number; status: string; total: string; valid_until: string | null; sent_at: Date | null;
  created_at: Date; rfq_id: string; rfq_no: string; rfq_title: string; client_name: string; region_code: string; region_id: string;
};

const QUOTE_SQL = `
  select q.id, q.quote_no, q.version, q.status, q.total::text, q.valid_until::text, q.sent_at, q.created_at, q.rfq_id, r.rfq_no, r.title as rfq_title,
         c.name as client_name, coalesce(rg.code, '') as region_code, q.region_id
    from quotations q join rfqs r on r.id = q.rfq_id join clients c on c.id = q.client_id left join regions rg on rg.id = q.region_id`;

export async function listQuotations(userId: string, f: { status?: string; clientId?: string; page?: number }) {
  return withUser(userId, async (tx) => {
    const where: string[] = []; const p: unknown[] = [];
    if (f.clientId) { p.push(f.clientId); where.push(`q.client_id = $${p.length}`); }
    if (f.status === "pending") where.push(`q.status = 'pending_approval'`);
    else if (f.status) { p.push(f.status); where.push(`q.status = $${p.length}`); }
    const w = where.length ? "where " + where.join(" and ") : "";
    const page = Math.max(1, f.page ?? 1);
    const total = await tx.one<{ n: string }>(`select count(*)::text as n from quotations q ${w}`, p);
    const rows = await tx.rows<QuoteRow>(`${QUOTE_SQL} ${w} order by (q.status = 'pending_approval') desc, q.created_at desc limit ${PAGE} offset ${(page - 1) * PAGE}`, p);
    return { rows, total: Number(total!.n), page };
  });
}

export type QuoteDetail = {
  q: QuoteRow & {
    terms: string | null; vat_rate: string; subtotal: string; vat_amount: string; decision_note: string | null; decided_at: Date | null;
    client_id: string; prepared_by_name: string | null; approved_by_name: string | null; manager_user_id: string | null; rfq_status: string;
  };
  items: { id: string; line_no: number; service_code: string | null; description: string; qty: string; unit: string; unit_price: string; line_total: string }[];
  project: { id: string; project_code: string } | null;
};

export async function getQuotation(userId: string, id: string): Promise<QuoteDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withUser(userId, async (tx) => {
    const q = await tx.one<QuoteDetail["q"]>(
      `select q.id, q.quote_no, q.version, q.status, q.total::text, q.valid_until::text, q.sent_at, q.created_at, q.rfq_id, r.rfq_no, r.title as rfq_title,
              c.name as client_name, coalesce(rg.code, '') as region_code, q.region_id, q.terms, q.vat_rate::text, q.subtotal::text, q.vat_amount::text,
              q.decision_note, q.decided_at, q.client_id, pp.full_name as prepared_by_name, ap.full_name as approved_by_name,
              m.user_id as manager_user_id, r.status as rfq_status
         from quotations q join rfqs r on r.id = q.rfq_id join clients c on c.id = q.client_id left join regions rg on rg.id = q.region_id
         left join profiles pp on pp.user_id = q.prepared_by left join profiles ap on ap.user_id = q.approved_by
         left join employees m on m.id = r.assigned_manager_id where q.id = $1`, [id]);
    if (!q) return null;
    const items = await tx.rows<QuoteDetail["items"][number]>(
      `select id, line_no, service_code, description, qty::text, unit, unit_price::text, line_total::text from quotation_items where quotation_id = $1 order by line_no`, [id]);
    const project = (await tx.one<{ id: string; project_code: string }>(`select id, project_code from projects where quotation_id = $1`, [id])) ?? null;
    return { q, items, project };
  });
}

export async function quotationsForRfq(userId: string, rfqId: string) {
  return withUser(userId, (tx) => tx.rows<{ id: string; quote_no: string; version: number; status: string; total: string }>(
    `select id, quote_no, version, status, total::text from quotations where rfq_id = $1 order by version desc`, [rfqId]));
}

/* ------------------------------------------------------------------ projects */
export type ProjectRow = {
  id: string; project_code: string; title: string; site_location: string | null; status: string; primary_service_code: string; service_name: string;
  start_date: string | null; end_date: string | null; client_name: string; region_code: string; created_at: Date; services: number;
};
const PROJECT_SQL = `
  select p.id, p.project_code, p.title, p.site_location, p.status, p.primary_service_code, s.name as service_name, p.start_date::text, p.end_date::text,
         c.name as client_name, coalesce(rg.code, '') as region_code, p.created_at,
         (select count(*)::int from project_services ps where ps.project_id = p.id) as services
    from projects p join services s on s.code = p.primary_service_code join clients c on c.id = p.client_id left join regions rg on rg.id = p.region_id`;

export async function listProjects(userId: string, f: { status?: string; clientId?: string; regionId?: string; q?: string; page?: number; limit?: number }) {
  return withUser(userId, async (tx) => {
    const where: string[] = []; const p: unknown[] = [];
    const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replace("?", `$${p.length}`)); };
    if (f.clientId) add("p.client_id = ?", f.clientId);
    if (f.regionId) add("p.region_id = ?", f.regionId);
    if (f.status === "active") where.push(`p.status in ('planning','in_progress','work_completed','on_hold')`);
    else if (f.status) add("p.status = ?", f.status);
    if (f.q?.trim()) add("(p.title ilike ? or p.project_code ilike ? or s.name ilike ?)", `%${f.q.trim().replace(/[%_]/g, "")}%`);
    const w = where.length ? "where " + where.join(" and ") : "";
    const limit = f.limit ?? PAGE; const page = Math.max(1, f.page ?? 1);
    const total = await tx.one<{ n: string }>(`select count(*)::text as n from projects p join services s on s.code = p.primary_service_code ${w}`, p);
    const rows = await tx.rows<ProjectRow>(`${PROJECT_SQL} ${w} order by p.created_at desc limit ${limit} offset ${(page - 1) * limit}`, p);
    return { rows, total: Number(total!.n), page };
  });
}

export type ProjectDetail = {
  p: ProjectRow & {
    client_id: string; region_id: string; region_name: string; rfq_id: string | null; rfq_no: string | null; quotation_id: string | null; quote_no: string | null;
    completed_on: string | null; invoice_requested_at: Date | null; quote_total: string | null;
  };
  services: { line_no: number; service_code: string; description: string; service_name: string }[];
  docs: { id: string; kind: string; title: string; issued_on: string | null; released: boolean; released_at: Date | null; file_id: string; original_name: string; size_bytes: string; mime: string; created_at: Date }[];
  invoices: { id: string; invoice_no: string; status: string; total: string; paid_amount: string; due_date: string | null }[];
};

export async function getProject(userId: string, id: string): Promise<ProjectDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withUser(userId, async (tx) => {
    const p = await tx.one<ProjectDetail["p"]>(
      `select p.id, p.project_code, p.title, p.site_location, p.status, p.primary_service_code, s.name as service_name, p.start_date::text, p.end_date::text,
              c.name as client_name, coalesce(rg.code, '') as region_code, p.created_at, 0 as services, p.client_id, p.region_id, coalesce(rg.name, '') as region_name, p.rfq_id, r.rfq_no,
              p.quotation_id, q.quote_no, p.completed_on::text, p.invoice_requested_at, q.total::text as quote_total
         from projects p join services s on s.code = p.primary_service_code join clients c on c.id = p.client_id left join regions rg on rg.id = p.region_id
         left join rfqs r on r.id = p.rfq_id left join quotations q on q.id = p.quotation_id where p.id = $1`, [id]);
    if (!p) return null;
    const services = await tx.rows<ProjectDetail["services"][number]>(
      `select ps.line_no, ps.service_code, ps.description, s.name as service_name from project_services ps join services s on s.code = ps.service_code where ps.project_id = $1 order by ps.line_no`, [id]);
    const docs = await tx.rows<ProjectDetail["docs"][number]>(
      `select d.id, d.kind, d.title, d.issued_on::text, d.released, d.released_at, d.file_id, f.original_name, f.size_bytes::text, f.mime, d.created_at
         from project_documents d join files f on f.id = d.file_id where d.project_id = $1 order by d.created_at desc`, [id]);
    const invoices = await tx.rows<ProjectDetail["invoices"][number]>(
      `select id, invoice_no, status, total::text, paid_amount::text, due_date::text from invoices where project_id = $1 order by created_at desc`, [id]);
    return { p, services, docs, invoices };
  });
}

/* ------------------------------------------------------------------ released documents (reports & certificates) */
export type DocRow = { id: string; kind: string; title: string; issued_on: string | null; released_at: Date | null; file_id: string; original_name: string; size_bytes: string; mime: string; project_id: string; project_code: string; project_title: string };

export async function listDocuments(userId: string, f: { clientId: string; kind?: string; limit?: number; q?: string }) {
  return withUser(userId, (tx) => {
    const p: unknown[] = [f.clientId]; let extra = "";
    if (f.kind) { p.push(f.kind); extra += ` and d.kind = $${p.length}`; }
    if (f.q?.trim()) { p.push(`%${f.q.trim().replace(/[%_]/g, "")}%`); extra += ` and (d.title ilike $${p.length} or pr.project_code ilike $${p.length})`; }
    return tx.rows<DocRow>(
      `select d.id, d.kind, d.title, d.issued_on::text, d.released_at, d.file_id, f.original_name, f.size_bytes::text, f.mime, pr.id as project_id, pr.project_code, pr.title as project_title
         from project_documents d join files f on f.id = d.file_id join projects pr on pr.id = d.project_id
        where pr.client_id = $1 and d.released ${extra} order by d.released_at desc nulls last limit ${f.limit ?? 100}`, p);
  });
}

/* ------------------------------------------------------------------ invoices */
export type InvoiceRow = {
  id: string; invoice_no: string; status: string; issue_date: string | null; due_date: string | null; total: string; paid_amount: string; balance: string;
  project_code: string; project_title: string; client_name: string; region_code: string; project_id: string; overdue: boolean;
};
const INVOICE_SQL = `
  select i.id, i.invoice_no, i.status, i.issue_date::text, i.due_date::text, i.total::text, i.paid_amount::text, (i.total - i.paid_amount)::text as balance,
         pr.project_code, pr.title as project_title, c.name as client_name, coalesce(rg.code, '') as region_code, i.project_id,
         (i.status in ('issued','partially_paid') and i.due_date < current_date) as overdue
    from invoices i join projects pr on pr.id = i.project_id join clients c on c.id = i.client_id left join regions rg on rg.id = i.region_id`;

export async function listInvoices(userId: string, f: { status?: string; clientId?: string; q?: string; page?: number }) {
  return withUser(userId, async (tx) => {
    const where: string[] = []; const p: unknown[] = [];
    const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replace("?", `$${p.length}`)); };
    if (f.clientId) add("i.client_id = ?", f.clientId);
    if (f.status === "open") where.push(`i.status in ('issued','partially_paid')`);
    else if (f.status) add("i.status = ?", f.status);
    if (f.q?.trim()) add("(i.invoice_no ilike ? or pr.project_code ilike ? or c.name ilike ?)", `%${f.q.trim().replace(/[%_]/g, "")}%`);
    const w = where.length ? "where " + where.join(" and ") : "";
    const page = Math.max(1, f.page ?? 1);
    const total = await tx.one<{ n: string }>(`select count(*)::text as n from invoices i join projects pr on pr.id = i.project_id join clients c on c.id = i.client_id ${w}`, p);
    const rows = await tx.rows<InvoiceRow>(`${INVOICE_SQL} ${w} order by i.created_at desc limit ${PAGE} offset ${(page - 1) * PAGE}`, p);
    return { rows, total: Number(total!.n), page };
  });
}

export type InvoiceDetail = {
  i: InvoiceRow & { notes: string | null; subtotal: string; vat_amount: string; vat_rate: string; client_id: string; region_id: string; created_at: Date };
  items: { id: string; line_no: number; description: string; qty: string; unit: string; unit_price: string; line_total: string }[];
  payments: { id: string; receipt_no: string; amount: string; method: string; reference: string | null; received_on: string }[];
  notices: { id: string; amount: string; reference: string; paid_on: string; status: string; review_note: string | null; created_at: Date; proof_file_id: string | null }[];
};

export async function getInvoice(userId: string, id: string): Promise<InvoiceDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withUser(userId, async (tx) => {
    const i = await tx.one<InvoiceDetail["i"]>(
      `${INVOICE_SQL.replace("i.project_id,", "i.project_id, i.notes, i.subtotal::text, i.vat_amount::text, i.vat_rate::text, i.client_id, i.region_id, i.created_at,")} where i.id = $1`, [id]);
    if (!i) return null;
    const items = await tx.rows<InvoiceDetail["items"][number]>(`select id, line_no, description, qty::text, unit, unit_price::text, line_total::text from invoice_items where invoice_id = $1 order by line_no`, [id]);
    const payments = await tx.rows<InvoiceDetail["payments"][number]>(`select id, receipt_no, amount::text, method, reference, received_on::text from payments where invoice_id = $1 order by received_on, created_at`, [id]);
    const notices = await tx.rows<InvoiceDetail["notices"][number]>(`select id, amount::text, reference, paid_on::text, status, review_note, created_at, proof_file_id from payment_notices where invoice_id = $1 order by created_at desc`, [id]);
    return { i, items, payments, notices };
  });
}

/* ------------------------------------------------------------------ client dashboard */
export async function clientHome(userId: string, clientId: string) {
  return withUser(userId, async (tx) => {
    const k = await tx.one<{ active: string; open_rfqs: string; pending_quotes: string; completed: string; outstanding: string; quotes_year: string; open_requests: string }>(
      `select
         (select count(*) from projects where client_id = $1 and status in ('planning','in_progress','work_completed','on_hold'))::text as active,
         (select count(*) from rfqs where client_id = $1 and kind = 'rfq' and status in ('submitted','under_review','assigned','in_estimation','quoted'))::text as open_rfqs,
         (select count(*) from quotations where client_id = $1 and status = 'sent')::text as pending_quotes,
         (select count(*) from projects where client_id = $1 and status = 'completed')::text as completed,
         (select coalesce(sum(total - paid_amount), 0) from invoices where client_id = $1 and status in ('issued','partially_paid'))::text as outstanding,
         (select count(*) from quotations where client_id = $1 and status in ('sent','accepted','rejected','expired','superseded') and extract(year from sent_at) = extract(year from now()))::text as quotes_year,
         (select count(*) from rfqs where client_id = $1 and kind = 'service_request' and status in ('submitted','under_review','assigned','in_estimation','quoted'))::text as open_requests`, [clientId]);
    const recent = await tx.rows<ProjectRow>(`${PROJECT_SQL} where p.client_id = $1 order by p.created_at desc limit 3`, [clientId]);
    const upcoming = await tx.rows<{ id: string; title: string; site_location: string | null; service_name: string; project_code: string; start_date: string; days: number }>(
      `select p.id, p.title, p.site_location, s.name as service_name, p.project_code, p.start_date::text, (p.start_date - current_date)::int as days
         from projects p join services s on s.code = p.primary_service_code
        where p.client_id = $1 and p.status = 'planning' and p.start_date >= current_date order by p.start_date limit 4`, [clientId]);
    return { k: k!, recent, upcoming };
  });
}

export async function clientShellCounts(userId: string, clientId: string) {
  return withUser(userId, async (tx) => {
    const r = await tx.one<{ rfqs: string; quotes: string; unread: string }>(
      `select (select count(*) from rfqs where client_id = $1 and kind = 'rfq' and status in ('submitted','under_review','assigned','in_estimation','quoted'))::text as rfqs,
              (select count(*) from quotations where client_id = $1 and status = 'sent')::text as quotes,
              (select count(*) from notifications where user_id = $2 and read_at is null)::text as unread`, [clientId, userId]);
    const support = await tx.one<{ value: { email?: string; phone?: string; name?: string } }>(`select value from settings where key = 'company.profile' and region_id is null`);
    const bank = await tx.one<{ value: { bank?: string; account_name?: string; iban?: string } | null }>(`select value from settings where key = 'finance.bank_details' and region_id is null`);
    return { rfqs: Number(r!.rfqs), quotes: Number(r!.quotes), unread: Number(r!.unread), support: support?.value ?? {}, bank: bank?.value ?? null };
  });
}

/* ------------------------------------------------------------------ accounts dashboard (Head Office) */
export async function accountsOverview(userId: string) {
  return withUser(userId, async (tx) => {
    const totals = await tx.one<{ invoiced: string; collected: string; outstanding: string; overdue: string; drafts: string; pending_notices: string }>(
      `select coalesce(sum(total) filter (where status <> 'void' and status <> 'draft'), 0)::text as invoiced,
              coalesce(sum(paid_amount) filter (where status <> 'void'), 0)::text as collected,
              coalesce(sum(total - paid_amount) filter (where status in ('issued','partially_paid')), 0)::text as outstanding,
              coalesce(sum(total - paid_amount) filter (where status in ('issued','partially_paid') and due_date < current_date), 0)::text as overdue,
              count(*) filter (where status = 'draft')::text as drafts,
              (select count(*) from payment_notices where status = 'pending')::text as pending_notices
         from invoices`);
    const byRegion = await tx.rows<{ code: string; name: string; invoiced: string; collected: string; outstanding: string }>(
      `select rg.code, rg.name,
              coalesce(sum(i.total) filter (where i.status not in ('void','draft')), 0)::text as invoiced,
              coalesce(sum(i.paid_amount) filter (where i.status <> 'void'), 0)::text as collected,
              coalesce(sum(i.total - i.paid_amount) filter (where i.status in ('issued','partially_paid')), 0)::text as outstanding
         from regions rg left join invoices i on i.region_id = rg.id group by rg.id order by rg.sort_order`);
    const requests = await tx.rows<{ id: string; project_code: string; title: string; client_name: string; region_code: string; requested: Date; quote_total: string | null }>(
      `select p.id, p.project_code, p.title, c.name as client_name, coalesce(rg.code, '') as region_code, p.invoice_requested_at as requested, q.total::text as quote_total
         from projects p join clients c on c.id = p.client_id left join regions rg on rg.id = p.region_id left join quotations q on q.id = p.quotation_id
        where p.invoice_requested_at is not null and not exists (select 1 from invoices i where i.project_id = p.id and i.status <> 'void')
        order by p.invoice_requested_at`);
    return { totals: totals!, byRegion, requests };
  });
}

export async function pendingNotices(userId: string) {
  return withUser(userId, (tx) => tx.rows<{ id: string; invoice_id: string; invoice_no: string; client_name: string; amount: string; reference: string; paid_on: string; balance: string; proof_file_id: string | null; created_at: Date }>(
    `select n.id, n.invoice_id, i.invoice_no, c.name as client_name, n.amount::text, n.reference, n.paid_on::text, (i.total - i.paid_amount)::text as balance, n.proof_file_id, n.created_at
       from payment_notices n join invoices i on i.id = n.invoice_id join clients c on c.id = n.client_id where n.status = 'pending' order by n.created_at`));
}

/* ------------------------------------------------------------------ client search */
export async function clientSearch(userId: string, clientId: string, q: string) {
  const like = `%${q.replace(/[%_]/g, "")}%`;
  return withUser(userId, async (tx) => ({
    rfqs: await tx.rows<{ id: string; rfq_no: string; title: string; status: string; kind: string }>(
      `select id, rfq_no, title, status, kind from rfqs where client_id = $1 and (title ilike $2 or rfq_no ilike $2) order by submitted_at desc limit 8`, [clientId, like]),
    projects: await tx.rows<{ id: string; project_code: string; title: string; status: string }>(
      `select id, project_code, title, status from projects where client_id = $1 and (title ilike $2 or project_code ilike $2) order by created_at desc limit 8`, [clientId, like]),
    quotes: await tx.rows<{ id: string; quote_no: string; rfq_title: string; status: string }>(
      `select q.id, q.quote_no, r.title as rfq_title, q.status from quotations q join rfqs r on r.id = q.rfq_id
        where q.client_id = $1 and q.status in ('sent','accepted','rejected','expired','superseded') and (q.quote_no ilike $2 or r.title ilike $2) limit 8`, [clientId, like]),
    invoices: await tx.rows<{ id: string; invoice_no: string; project_code: string; status: string }>(
      `select i.id, i.invoice_no, pr.project_code, i.status from invoices i join projects pr on pr.id = i.project_id where i.client_id = $1 and (i.invoice_no ilike $2 or pr.project_code ilike $2) limit 8`, [clientId, like]),
    docs: await listDocuments(userId, { clientId, q, limit: 8 }),
  }));
}
