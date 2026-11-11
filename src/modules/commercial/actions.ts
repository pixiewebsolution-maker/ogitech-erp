"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withUser, type Tx } from "@/lib/db";
import { dbMessage, emptyToNull, fail, fieldErrors, formValues, ok, type ActionState } from "@/lib/actions";
import { requireContext } from "@/lib/session";
import { saveFile, removeStored, UploadError } from "@/lib/storage";
import { decisionSchema, docSchema, issueSchema, lineSchema, noticeSchema, paymentSchema, projectSchema, quoteMetaSchema, PROJECT_STATUS } from "./schema";

const isRedirect = (e: unknown) => typeof e === "object" && e !== null && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT");
const bad = (e: unknown, values?: Record<string, string>) => fail(dbMessage(e), undefined, values);

/* ================================================================== quotations (region prepares, Head Office issues, client decides) */
async function rfqRegion(tx: Tx, rfqId: string) {
  return tx.one<{ code: string; manager_user: string | null; rfq_no: string }>(
    `select rg.code, m.user_id as manager_user, r.rfq_no from rfqs r left join regions rg on rg.id = r.assigned_region_id left join employees m on m.id = r.assigned_manager_id where r.id = $1`, [rfqId]);
}
const refreshQuote = (qid: string, rfqId: string, code: string | undefined) => {
  revalidatePath(`/admin/quotations/${qid}`); revalidatePath("/admin/quotations");
  if (code) { revalidatePath(`/r/${code}/rfqs/${rfqId}`); revalidatePath(`/r/${code}/rfqs`); }
};

export async function startQuotation(rfqId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      await tx.rows(`insert into quotations (rfq_id) values ($1)`, [rfqId]);
      return (await rfqRegion(tx, rfqId))?.code;
    });
    refreshQuote("", rfqId, code);
    return ok("Draft quotation started.");
  } catch (e) { return bad(e); }
}

export async function saveQuoteMeta(qid: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = quoteMetaSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  try {
    const rfq = await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`update quotations set valid_until = $2, terms = $3 where id = $1 and status = 'draft' returning rfq_id`, [qid, parsed.data.valid_until, emptyToNull(parsed.data.terms)]);
      return r.rows[0]?.rfq_id as string | undefined;
    });
    if (!rfq) return fail("Only a draft quotation can be edited.", undefined, values);
    revalidatePath(`/admin/quotations/${qid}`);
    return ok("Saved.");
  } catch (e) { return bad(e, values); }
}

export async function addQuoteLine(qid: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = lineSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const v = parsed.data;
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      const n = await tx.one<{ n: number }>(`select coalesce(max(line_no), 0) + 1 as n from quotation_items where quotation_id = $1`, [qid]);
      await tx.rows(`insert into quotation_items (quotation_id, line_no, service_code, description, qty, unit, unit_price) values ($1,$2,$3,$4,$5,$6,$7)`,
        [qid, n!.n, emptyToNull(v.service_code), v.description, v.qty, v.unit, v.unit_price]);
    });
    revalidatePath(`/admin/quotations/${qid}`);
    return ok("Line added.");
  } catch (e) { return bad(e, values); }
}

export async function removeQuoteLine(qid: string, lineId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, (tx) => tx.rows(`delete from quotation_items where id = $1 and quotation_id = $2`, [lineId, qid]));
    revalidatePath(`/admin/quotations/${qid}`);
    return ok("Removed.");
  } catch (e) { return bad(e); }
}

async function moveQuote(qid: string, to: string, note: string | null, after?: (tx: Tx, q: { rfq_id: string; quote_no: string; client_id: string; region: string; manager_user: string | null }) => Promise<void>) {
  const ctx = await requireContext();
  return withUser(ctx.userId, async (tx) => {
    const q = await tx.one<{ rfq_id: string; quote_no: string; client_id: string; region: string; manager_user: string | null }>(
      `update quotations q set status = $2, decision_note = coalesce($3, q.decision_note) where q.id = $1 returning q.rfq_id, q.quote_no, q.client_id,
         (select code from regions where id = q.region_id) as region,
         (select e.user_id from rfqs r join employees e on e.id = r.assigned_manager_id where r.id = q.rfq_id) as manager_user`, [qid, to, note]);
    if (!q) throw new Error("row-level security: quotation not found");
    if (after) await after(tx, q);
    return q;
  });
}

export async function submitQuotation(qid: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  try {
    const q = await moveQuote(qid, "pending_approval", null, async (tx, q) => {
      await tx.rows(`select app.notify_role('super_admin', 'quotation.pending', $1, 'A quotation is waiting for your approval.', 'quotation', $2)`, [`Quotation ${q.quote_no} to approve`, qid]);
    });
    refreshQuote(qid, q.rfq_id, q.region);
    return ok("Sent to Head Office for approval.");
  } catch (e) { return bad(e); }
}

export async function withdrawQuotation(qid: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  try { const q = await moveQuote(qid, "draft", null); refreshQuote(qid, q.rfq_id, q.region); return ok("Returned to draft."); } catch (e) { return bad(e); }
}

export async function returnQuotation(qid: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const note = String(fd.get("note") ?? "").trim();
  if (note.length < 5) return fail("Tell the region what to change.", { note: "Enter a short instruction" }, { note });
  try {
    const q = await moveQuote(qid, "draft", note, async (tx, q) => {
      if (q.manager_user) await tx.rows(`select app.notify($1, null, 'quotation.returned', $2, $3, 'quotation', $4)`, [q.manager_user, `Quotation ${q.quote_no} returned`, note, qid]);
    });
    refreshQuote(qid, q.rfq_id, q.region);
    return ok("Returned to the region for revision.");
  } catch (e) { return bad(e, { note }); }
}

export async function sendQuotation(qid: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  try {
    const q = await moveQuote(qid, "sent", null, async (tx, q) => {
      await tx.rows(`select app.notify_client($1, 'quotation.sent', $2, 'Your quotation is ready for approval.', 'quotation', $3)`, [q.client_id, `Quotation ${q.quote_no} is ready`, qid]);
    });
    refreshQuote(qid, q.rfq_id, q.region);
    revalidatePath("/client/quotations"); revalidatePath("/client");
    return ok("Quotation sent to the client.");
  } catch (e) { return bad(e); }
}

/** Client decision. Acceptance creates the project; the redirect lands on it. */
export async function decideQuotation(qid: string, decision: "accepted" | "rejected", _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = decisionSchema.safeParse(values);
  if (!parsed.success) return fail("Please shorten your note.", fieldErrors(parsed.error), values);
  if (decision === "rejected" && parsed.data.note.length < 5) return fail("Please tell us why, so we can help.", { note: "Enter a short reason" }, values);
  const ctx = await requireContext();
  if (!ctx.client) return fail("Only the client can decide on a quotation.");
  try {
    const out = await withUser(ctx.userId, async (tx) => {
      const q = await tx.one<{ quote_no: string; rfq_id: string; region: string }>(
        `update quotations q set status = $2, decision_note = nullif($3,'') where q.id = $1 returning q.quote_no, q.rfq_id, (select code from regions where id = q.region_id) as region`,
        [qid, decision, parsed.data.note]);
      if (!q) throw new Error("This quotation is no longer open for a decision.");
      const proj = decision === "accepted" ? await tx.one<{ id: string; project_code: string }>(`select id, project_code from projects where quotation_id = $1`, [qid]) : undefined;
      const title = decision === "accepted" ? `Quotation ${q.quote_no} accepted` : `Quotation ${q.quote_no} rejected`;
      const body = decision === "accepted" ? `${ctx.client!.name} accepted. Project ${proj?.project_code} was created.` : `${ctx.client!.name}: ${parsed.data.note}`;
      await tx.rows(`select app.notify_role('super_admin', 'quotation.decided', $1, $2, 'quotation', $3)`, [title, body, qid]);
      return { q, proj };
    });
    refreshQuote(qid, out.q.rfq_id, out.q.region);
    for (const p of ["/client", "/client/quotations", "/client/projects", `/client/quotations/${qid}`]) revalidatePath(p);
    if (out.proj) redirect(`/client/projects/${out.proj.id}?created=1`);
    return ok("Your decision has been recorded.");
  } catch (e) {
    if (isRedirect(e)) throw e;
    return e instanceof Error && !/violates|row-level|trigger/.test(e.message) && /no longer open|expired|cannot move/.test(e.message) ? fail(e.message) : bad(e, values);
  }
}

/* ================================================================== projects (region manages, client follows) */
async function projectCtx(tx: Tx, id: string) {
  return tx.one<{ code: string; project_code: string; client_id: string; title: string }>(
    `select rg.code, p.project_code, p.client_id, p.title from projects p join regions rg on rg.id = p.region_id where p.id = $1`, [id]);
}
const refreshProject = (id: string, code: string) => {
  for (const p of [`/r/${code}/projects`, `/r/${code}/projects/${id}`, "/admin/projects", `/client/projects/${id}`, "/client/projects", "/client", "/client/history", "/client/reports", "/client/schedule", "/accounts"]) revalidatePath(p);
};

export async function updateProject(pid: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = projectSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const v = parsed.data;
  const ctx = await requireContext();
  try {
    const out = await withUser(ctx.userId, async (tx) => {
      const before = await tx.one<{ status: string }>(`select status from projects where id = $1`, [pid]);
      if (!before) throw new Error("row-level security: project not found");
      const res = await tx.client.query(`update projects set status = $2, start_date = $3, end_date = $4 where id = $1`, [pid, v.status, emptyToNull(v.start_date), emptyToNull(v.end_date)]);
      if (!res.rowCount) throw new Error("row-level security: not allowed");
      const c = await projectCtx(tx, pid);
      if (c && before.status !== v.status) {
        await tx.rows(`select app.notify_client($1, 'project.status', $2, $3, 'project', $4)`, [c.client_id, `${c.project_code}: ${PROJECT_STATUS[v.status].label}`, c.title, pid]);
      }
      return c;
    });
    if (out) refreshProject(pid, out.code);
    return ok("Project updated.");
  } catch (e) { return bad(e, values); }
}

export async function uploadProjectDocument(pid: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = docSchema.safeParse(values);
  const file = fd.get("file");
  const errors = parsed.success ? {} : fieldErrors(parsed.error);
  if (!(file instanceof File) || file.size === 0) errors.file = "Choose a PDF or image";
  if (Object.keys(errors).length || !parsed.success) return fail("Please correct the highlighted fields.", errors, values);
  const ctx = await requireContext();
  try {
    const out = await withUser(ctx.userId, async (tx) => {
      const pr = await tx.one<{ region_id: string; code: string }>(`select p.region_id, rg.code from projects p join regions rg on rg.id = p.region_id where p.id = $1`, [pid]);
      if (!pr) throw new Error("row-level security: project not found");
      const f = await saveFile({ tx, userId: ctx.userId, regionId: pr.region_id, regionCode: pr.code, kind: "project_document", readPerm: "project.read",
        originalName: (file as File).name, buffer: Buffer.from(await (file as File).arrayBuffer()), allow: ["pdf", "image"] });
      await tx.rows(`insert into project_documents (project_id, kind, title, file_id, issued_on) values ($1,$2,$3,$4,$5)`, [pid, parsed.data.kind, parsed.data.title, f.id, emptyToNull(parsed.data.issued_on)]);
      return pr.code;
    });
    refreshProject(pid, out);
    return ok("Uploaded. The client cannot see it until you release it.");
  } catch (e) { return e instanceof UploadError ? fail(e.message, { file: e.message }, values) : bad(e, values); }
}

export async function setDocumentReleased(pid: string, docId: string, released: boolean, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    const out = await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`update project_documents set released = $3 where id = $1 and project_id = $2`, [docId, pid, released]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
      const c = await projectCtx(tx, pid);
      if (released && c) {
        const d = await tx.one<{ title: string }>(`select title from project_documents where id = $1`, [docId]);
        await tx.rows(`select app.notify_client($1, 'project.document', $2, $3, 'project', $4)`, [c.client_id, `New document: ${d?.title}`, `${c.project_code} · ${c.title}`, pid]);
      }
      return c;
    });
    if (out) refreshProject(pid, out.code);
    return ok(released ? "Released to the client." : "Withdrawn from the client.");
  } catch (e) { return bad(e); }
}

export async function deleteProjectDocument(pid: string, docId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    const out = await withUser(ctx.userId, async (tx) => {
      const d = await tx.one<{ file_id: string; storage_path: string }>(
        `select d.file_id, f.storage_path from project_documents d join files f on f.id = d.file_id where d.id = $1 and d.project_id = $2`, [docId, pid]);
      if (!d) throw new Error("row-level security: not found");
      await tx.rows(`delete from project_documents where id = $1`, [docId]);
      await tx.rows(`delete from files where id = $1`, [d.file_id]);
      return { path: d.storage_path, c: await projectCtx(tx, pid) };
    });
    await removeStored(out.path);
    if (out.c) refreshProject(pid, out.c.code);
    return ok("Deleted.");
  } catch (e) { return bad(e); }
}

export async function requestInvoice(pid: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    const out = await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`update projects set invoice_requested_at = now() where id = $1 and invoice_requested_at is null`, [pid]);
      if (!r.rowCount) throw new Error("This project already has an invoice request, or you cannot raise one.");
      const c = await projectCtx(tx, pid);
      for (const role of ["accounts_manager", "accounts_officer"])
        await tx.rows(`select app.notify_role($1, 'invoice.requested', $2, $3, 'project', $4)`, [role, `Invoice requested: ${c?.project_code}`, c?.title ?? "", pid]);
      return c;
    });
    if (out) refreshProject(pid, out.code);
    return ok("Invoice request sent to Head Office Accounts.");
  } catch (e) { return e instanceof Error && /already has/.test(e.message) ? fail(e.message) : bad(e); }
}

/* ================================================================== invoices & payments (Head Office Accounts) */
const refreshInvoice = (id?: string) => {
  for (const p of ["/accounts", "/accounts/invoices", "/accounts/payments", "/client", "/client/invoices"]) revalidatePath(p);
  if (id) { revalidatePath(`/accounts/invoices/${id}`); revalidatePath(`/client/invoices/${id}`); }
};

export async function createInvoice(projectId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  let id: string;
  try {
    id = await withUser(ctx.userId, async (tx) => {
      const inv = await tx.one<{ id: string }>(`insert into invoices (project_id) values ($1) returning id`, [projectId]);
      // start from the accepted quotation's lines
      await tx.rows(
        `insert into invoice_items (invoice_id, line_no, description, qty, unit, unit_price)
         select $1, qi.line_no, qi.description, qi.qty, qi.unit, qi.unit_price from quotation_items qi join projects p on p.quotation_id = qi.quotation_id where p.id = $2 order by qi.line_no`, [inv!.id, projectId]);
      return inv!.id;
    });
  } catch (e) { return bad(e); }
  refreshInvoice();
  redirect(`/accounts/invoices/${id}`);
}

export async function addInvoiceLine(iid: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = lineSchema.omit({ service_code: true }).safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const v = parsed.data;
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      const n = await tx.one<{ n: number }>(`select coalesce(max(line_no), 0) + 1 as n from invoice_items where invoice_id = $1`, [iid]);
      await tx.rows(`insert into invoice_items (invoice_id, line_no, description, qty, unit, unit_price) values ($1,$2,$3,$4,$5,$6)`, [iid, n!.n, v.description, v.qty, v.unit, v.unit_price]);
    });
    revalidatePath(`/accounts/invoices/${iid}`);
    return ok("Line added.");
  } catch (e) { return bad(e, values); }
}

export async function removeInvoiceLine(iid: string, lineId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try { await withUser(ctx.userId, (tx) => tx.rows(`delete from invoice_items where id = $1 and invoice_id = $2`, [lineId, iid])); revalidatePath(`/accounts/invoices/${iid}`); return ok("Removed."); } catch (e) { return bad(e); }
}

export async function issueInvoice(iid: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = issueSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      const r = await tx.one<{ client_id: string; invoice_no: string; total: string }>(
        `update invoices set status = 'issued', due_date = $2, notes = $3 where id = $1 returning client_id, invoice_no, total::text`, [iid, parsed.data.due_date, emptyToNull(parsed.data.notes)]);
      if (!r) throw new Error("row-level security: not found");
      await tx.rows(`select app.notify_client($1, 'invoice.issued', $2, $3, 'invoice', $4)`, [r.client_id, `Invoice ${r.invoice_no} issued`, `Amount due SAR ${r.total}. Due ${parsed.data.due_date}.`, iid]);
    });
    refreshInvoice(iid);
    return ok("Invoice issued and sent to the client.");
  } catch (e) { return bad(e, values); }
}

export async function voidInvoice(iid: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try { await withUser(ctx.userId, (tx) => tx.rows(`update invoices set status = 'void' where id = $1`, [iid])); refreshInvoice(iid); return ok("Invoice voided."); } catch (e) { return bad(e); }
}

export async function recordPayment(iid: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = paymentSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const v = parsed.data;
  const ctx = await requireContext();
  try {
    const receipt = await withUser(ctx.userId, async (tx) => {
      const p = await tx.one<{ receipt_no: string; client_id: string; invoice_no: string }>(
        `with pay as (insert into payments (invoice_id, amount, method, reference, received_on) values ($1,$2,$3,$4,$5) returning receipt_no)
         select pay.receipt_no, i.client_id, i.invoice_no from pay, invoices i where i.id = $1`, [iid, v.amount, v.method, emptyToNull(v.reference), v.received_on]);
      await tx.rows(`select app.notify_client($1, 'payment.received', $2, $3, 'invoice', $4)`, [p!.client_id, `Payment received for ${p!.invoice_no}`, `Receipt ${p!.receipt_no}: SAR ${v.amount}.`, iid]);
      return p!.receipt_no;
    });
    refreshInvoice(iid);
    return ok(`Payment recorded. Receipt ${receipt}.`);
  } catch (e) { return bad(e, values); }
}

export async function reviewNotice(noticeId: string, decision: "confirmed" | "rejected", _p: ActionState, fd: FormData): Promise<ActionState> {
  const note = String(fd.get("note") ?? "").trim();
  if (decision === "rejected" && note.length < 5) return fail("Tell the client why.", { note: "Enter a short reason" }, { note });
  const ctx = await requireContext();
  try {
    const iid = await withUser(ctx.userId, async (tx) => {
      const n = await tx.one<{ invoice_id: string; client_id: string; amount: string; reference: string; paid_on: string; invoice_no: string }>(
        `select n.invoice_id, n.client_id, n.amount::text, n.reference, n.paid_on::text, i.invoice_no from payment_notices n join invoices i on i.id = n.invoice_id where n.id = $1 and n.status = 'pending'`, [noticeId]);
      if (!n) throw new Error("This notice was already reviewed.");
      if (decision === "confirmed")
        await tx.rows(`insert into payments (invoice_id, amount, method, reference, received_on) values ($1,$2,'bank_transfer',$3,$4)`, [n.invoice_id, n.amount, n.reference, n.paid_on]);
      await tx.rows(`update payment_notices set status = $2, review_note = nullif($3,'') where id = $1`, [noticeId, decision, note]);
      await tx.rows(`select app.notify_client($1, 'payment.notice', $2, $3, 'invoice', $4)`,
        [n.client_id, decision === "confirmed" ? `Payment confirmed for ${n.invoice_no}` : `Payment not confirmed for ${n.invoice_no}`,
          decision === "confirmed" ? `We received SAR ${n.amount}. Thank you.` : note, n.invoice_id]);
      return n.invoice_id;
    });
    refreshInvoice(iid);
    return ok(decision === "confirmed" ? "Confirmed and recorded as a payment." : "Rejected. The client has been told why.");
  } catch (e) { return e instanceof Error && /already reviewed/.test(e.message) ? fail(e.message) : bad(e, { note }); }
}

/** Client tells Accounts that they paid. Accounts verifies against the bank and records the payment. */
export async function submitPaymentNotice(iid: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = noticeSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const v = parsed.data;
  const ctx = await requireContext();
  if (!ctx.client) return fail("Only the client can send a payment notice.");
  const proof = fd.get("proof");
  try {
    await withUser(ctx.userId, async (tx) => {
      let proofId: string | null = null;
      if (proof instanceof File && proof.size > 0) {
        const no = (await tx.one<{ client_no: string }>(`select client_no from clients where id = $1`, [ctx.client!.id]))?.client_no;
        proofId = (await saveFile({ tx, userId: ctx.userId, regionId: null, regionCode: null, clientId: ctx.client!.id, clientNo: no, kind: "payment_proof",
          readPerm: "payment.manage", originalName: proof.name, buffer: Buffer.from(await proof.arrayBuffer()), allow: ["pdf", "image"] })).id;
      }
      await tx.rows(`insert into payment_notices (invoice_id, amount, reference, paid_on, proof_file_id) values ($1,$2,$3,$4,$5)`, [iid, v.amount, v.reference, v.paid_on, proofId]);
      const inv = await tx.one<{ invoice_no: string }>(`select invoice_no from invoices where id = $1`, [iid]);
      for (const role of ["accounts_manager", "accounts_officer"])
        await tx.rows(`select app.notify_role($1, 'payment.notice', $2, $3, 'invoice', $4)`, [role, `Payment notice for ${inv?.invoice_no}`, `${ctx.client!.name}: SAR ${v.amount}, ref ${v.reference}`, iid]);
    });
    refreshInvoice(iid);
    return ok("Thank you. Accounts will confirm your payment shortly.");
  } catch (e) { return e instanceof UploadError ? fail(e.message, { proof: e.message }, values) : bad(e, values); }
}
