"use server";

import { revalidatePath } from "next/cache";
import { hashPassword } from "better-auth/crypto";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { withUser, type Tx } from "@/lib/db";
import { dbMessage, emptyToNull, fail, fieldErrors, formValues, ok, temporaryPassword, type ActionState } from "@/lib/actions";
import { requireContext } from "@/lib/session";
import { assignSchema, declineSchema, RFQ_STATUS, type RfqStatus } from "./schema";

async function triage<T>(run: (tx: Tx, userId: string) => Promise<T>): Promise<{ state: ActionState } | { out: T }> {
  const ctx = await requireContext();
  if (!ctx.can("rfq.triage", null)) return { state: fail("Only Head Office can triage RFQs.") };
  return { out: await withUser(ctx.userId, (tx) => run(tx, ctx.userId)) };
}

const done = (id: string) => {
  revalidatePath("/admin/rfqs");
  revalidatePath(`/admin/rfqs/${id}`);
  revalidatePath("/admin");
};

async function tell(tx: Tx, rfqId: string, status: RfqStatus, extra?: string) {
  const r = await tx.one<{ client_id: string; rfq_no: string }>(`select client_id, rfq_no from rfqs where id = $1`, [rfqId]);
  if (!r) return;
  await tx.rows(`select app.notify_client($1, 'rfq.status', $2, $3, 'rfq', $4)`,
    [r.client_id, `${r.rfq_no}: ${RFQ_STATUS[status].label}`, extra ? `${RFQ_STATUS[status].client} ${extra}` : RFQ_STATUS[status].client, rfqId]);
}

export async function startReview(rfqId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  try {
    const r = await triage(async (tx) => {
      const res = await tx.client.query(`update rfqs set status = 'under_review', status_note = null where id = $1 and status = 'submitted'`, [rfqId]);
      if (!res.rowCount) return "This RFQ is not waiting for review.";
      await tell(tx, rfqId, "under_review");
      return null;
    });
    if ("state" in r) return r.state;
    done(rfqId);
    return r.out ? fail(r.out) : ok("Review started. The client has been notified.");
  } catch (e) { return fail(dbMessage(e)); }
}

export async function assignRfq(rfqId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = assignSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const v = parsed.data;
  try {
    const r = await triage(async (tx) => {
      const mgr = await tx.one<{ user_id: string | null; full_name: string }>(
        `select e.user_id, e.full_name from employees e join designations d on d.id = e.designation_id
          where e.id = $1 and e.region_id = $2 and d.name = 'Branch Manager' and e.status in ('active','on_leave')`, [v.manager_id, v.region_id]);
      if (!mgr) return "Choose a Branch Manager who belongs to the selected region.";
      const res = await tx.client.query(
        `update rfqs set status = 'assigned', assigned_region_id = $2, assigned_manager_id = $3, status_note = nullif($4,'')
          where id = $1 and status = 'under_review'`, [rfqId, v.region_id, v.manager_id, v.note]);
      if (!res.rowCount) return "Start the review first: only RFQs under review can be assigned.";
      // the client now belongs to that region (first assignment decides)
      await tx.rows(`update clients set region_id = $2 where region_id is null and id = (select client_id from rfqs where id = $1)`, [rfqId, v.region_id]);
      await tell(tx, rfqId, "assigned");
      if (mgr.user_id) {
        const n = await tx.one<{ rfq_no: string; title: string }>(`select rfq_no, title from rfqs where id = $1`, [rfqId]);
        await tx.rows(`select app.notify($1, $2, 'rfq.assigned', $3, $4, 'rfq', $5)`, [mgr.user_id, v.region_id, `RFQ ${n!.rfq_no} assigned to you`, n!.title, rfqId]);
      }
      return null;
    });
    if ("state" in r) return r.state;
    done(rfqId);
    return r.out ? fail(r.out, undefined, values) : ok("Assigned. The client and the regional manager have been notified.");
  } catch (e) { return fail(dbMessage(e), undefined, values); }
}

export async function declineRfq(rfqId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = declineSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  try {
    const r = await triage(async (tx) => {
      const res = await tx.client.query(
        `update rfqs set status = 'declined', status_note = $2 where id = $1 and status in ('submitted','under_review','assigned','in_estimation','quoted')`,
        [rfqId, parsed.data.note]);
      if (!res.rowCount) return "This RFQ can no longer be declined.";
      await tell(tx, rfqId, "declined", `Reason: ${parsed.data.note}`);
      return null;
    });
    if ("state" in r) return r.state;
    done(rfqId);
    return r.out ? fail(r.out, undefined, values) : ok("RFQ declined. The client has been told why.");
  } catch (e) { return fail(dbMessage(e), undefined, values); }
}

/* ------------------------------------------------------------------ client companies (Super Admin) */
const clientSchema = z.object({
  name: z.string().trim().min(2, "Enter the company name").max(150),
  cr_number: z.string().trim().max(40),
  vat_number: z.string().trim().max(40),
  city: z.string().trim().max(80),
  address: z.string().trim().max(300),
  contact_name: z.string().trim().min(2, "Enter the contact's name").max(120),
  contact_email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  contact_mobile: z.string().trim().max(30),
  job_title: z.string().trim().max(80),
});

/** Creates the client company and the first sign-in contact. Shown-once temporary password. */
export async function createClient(_p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = clientSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const v = parsed.data;
  const ctx = await requireContext();
  if (!ctx.can("client.manage", null) || !ctx.can("user.manage", null)) return fail("Only Super Admin can create client accounts.");
  const pw = temporaryPassword();
  try {
    const msg = await withUser(ctx.userId, async (tx) => {
      if (await tx.one(`select 1 from "user" where lower(email) = $1`, [v.contact_email])) return "That email address is already used by another account.";
      const client = await tx.one<{ id: string; client_no: string }>(
        `insert into clients (name, cr_number, vat_number, city, address) values ($1,$2,$3,$4,$5) returning id, client_no`,
        [v.name, emptyToNull(v.cr_number), emptyToNull(v.vat_number), emptyToNull(v.city), emptyToNull(v.address)]);
      const uid = randomUUID();
      await tx.rows(`insert into "user" (id, name, email, "emailVerified") values ($1,$2,$3,true)`, [uid, v.contact_name, v.contact_email]);
      await tx.rows(`insert into account (id, "accountId", "providerId", "userId", password, "updatedAt") values ($1,$2,'credential',$2,$3,now())`,
        [randomUUID(), uid, await hashPassword(pw)]);
      await tx.rows(`insert into profiles (user_id, full_name, created_by, must_change_password, password_reset_at) values ($1,$2,$3,true,now())`, [uid, v.contact_name, ctx.userId]);
      await tx.rows(
        `insert into client_contacts (client_id, user_id, full_name, email, mobile, job_title, is_primary) values ($1,$2,$3,$4,$5,$6,true)`,
        [client!.id, uid, v.contact_name, v.contact_email, emptyToNull(v.contact_mobile), emptyToNull(v.job_title)]);
      return null;
    });
    if (msg) return fail(msg, { contact_email: msg }, values);
    // no revalidation here: it would remount this form and erase the one-time password
    return ok(`Client created. Sign-in: ${v.contact_email}`, { secret: { label: "Temporary password", value: pw } });
  } catch (e) { return fail(dbMessage(e), undefined, values); }
}
