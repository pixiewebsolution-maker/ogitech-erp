"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withUser } from "@/lib/db";
import { dbMessage, fail, fieldErrors, formValues, ok, type ActionState } from "@/lib/actions";
import { requireContext } from "@/lib/session";
import { saveFile, UploadError } from "@/lib/storage";
import { rfqSchema } from "./schema";

const MAX_FILES = 5;

/** A client submits a request for quotation, with optional attachments. */
export async function submitRfq(_p: ActionState, fd: FormData): Promise<ActionState> {
  return createRequest("rfq", fd);
}

export async function submitServiceRequest(_p: ActionState, fd: FormData): Promise<ActionState> {
  return createRequest("service_request", fd);
}

async function createRequest(kind: "rfq" | "service_request", fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  if (!ctx.client) return fail("Only client accounts can submit an RFQ.");
  const client = ctx.client;

  const values = formValues(fd);
  const services = fd.getAll("services").map(String);
  const parsed = rfqSchema.safeParse({ ...values, services });
  const files = fd.getAll("attachments").filter((f): f is File => f instanceof File && f.size > 0);
  const errors = parsed.success ? {} : fieldErrors(parsed.error);
  if (files.length > MAX_FILES) errors.attachments = `Attach up to ${MAX_FILES} files`;
  if (parsed.success && parsed.data.required_by && parsed.data.required_by < new Date().toISOString().slice(0, 10)) errors.required_by = "Choose a date in the future";
  if (Object.keys(errors).length || !parsed.success) return fail("Please correct the highlighted fields.", errors, values);
  const v = parsed.data;

  let id: string;
  try {
    id = await withUser(ctx.userId, async (tx) => {
      const rfq = await tx.one<{ id: string; rfq_no: string }>(
        `insert into rfqs (client_id, submitted_by, title, description, site_location, required_by, kind, related_project_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8) returning id, rfq_no`,
        [client.id, ctx.userId, v.title, v.description, v.site_location, v.required_by || null, kind, v.related_project_id || null]);
      for (const code of v.services) await tx.rows(`insert into rfq_services (rfq_id, service_code) values ($1,$2)`, [rfq!.id, code]);
      const clientNo = (await tx.one<{ client_no: string }>(`select client_no from clients where id = $1`, [client.id]))?.client_no;
      for (const f of files) {
        const saved = await saveFile({
          tx, userId: ctx.userId, regionId: null, regionCode: null, clientId: client.id, clientNo,
          kind: "rfq_attachment", readPerm: "rfq.read", originalName: f.name, buffer: Buffer.from(await f.arrayBuffer()), allow: ["pdf", "image"],
        });
        await tx.rows(`insert into rfq_attachments (rfq_id, file_id) values ($1,$2)`, [rfq!.id, saved.id]);
      }
      await tx.rows(`select app.notify($1, null, 'rfq.received', $2, $3, 'rfq', $4)`,
        [ctx.userId, `${kind === "rfq" ? "RFQ" : "Service request"} ${rfq!.rfq_no} received`, "We will review it and come back to you.", rfq!.id]);
      await tx.rows(`select app.notify_role('super_admin', 'rfq.new', $1, $2, 'rfq', $3)`,
        [`New ${kind === "rfq" ? "RFQ" : "service request"} ${rfq!.rfq_no}`, `${client.name}: ${v.title}`, rfq!.id]);
      return rfq!.id;
    });
  } catch (e) {
    return fail(e instanceof UploadError ? e.message : dbMessage(e), e instanceof UploadError ? { attachments: e.message } : undefined, values);
  }
  revalidatePath("/client");
  revalidatePath("/client/rfqs");
  revalidatePath("/client/service-requests");
  revalidatePath("/admin/rfqs");
  redirect(`/client/rfqs/${id}?submitted=1`);
}

/** A client withdraws a request that has not been assigned yet. */
export async function cancelRfq(rfqId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  if (!ctx.client) return fail("Only the client can cancel this request.");
  try {
    const res = await withUser(ctx.userId, (tx) => tx.client.query(
      `update rfqs set status = 'cancelled', status_note = 'Cancelled by the client' where id = $1 and status in ('submitted','under_review')`, [rfqId]));
    if (!res.rowCount) return fail("This request can no longer be cancelled. Contact us if you need a change.");
    await withUser(ctx.userId, (tx) => tx.rows(`select app.notify_role('super_admin', 'rfq.cancelled', 'RFQ cancelled by client', $1, 'rfq', $2)`, [ctx.client!.name, rfqId]));
    revalidatePath("/client");
    revalidatePath("/client/rfqs");
    revalidatePath(`/client/rfqs/${rfqId}`);
    revalidatePath("/admin/rfqs");
    return ok("Request cancelled.");
  } catch (e) { return fail(dbMessage(e)); }
}
