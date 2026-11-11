"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withUser, type Tx } from "@/lib/db";
import { dbMessage, emptyToNull, fail, fieldErrors, formValues, ok, type ActionState } from "@/lib/actions";
import { requireContext } from "@/lib/session";
import { getRegion } from "@/lib/regions";
import { removeStored, saveFile, UploadError } from "@/lib/storage";
import { allocSchema, assetSchema, certSchema, maintSchema, statusSchema, transferSchema } from "./schema";

const bad = (e: unknown, values?: Record<string, string>) => fail(dbMessage(e), undefined, values);
const isRedirect = (e: unknown) => typeof e === "object" && e !== null && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT");

async function assetCtx(tx: Tx, id: string) {
  return tx.one<{ region_id: string; code: string; tag: string; name: string }>(
    `select a.region_id, rg.code, a.asset_tag as tag, a.name from assets a join regions rg on rg.id = a.region_id where a.id = $1`, [id]);
}
const refresh = (assetId: string, code: string) => {
  for (const p of [`/r/${code}/equipment`, `/r/${code}/equipment/${assetId}`, "/admin/equipment", "/admin/equipment/transfers"]) revalidatePath(p);
};

/* ------------------------------------------------------------------ register / edit */
function cols(v: ReturnType<typeof assetSchema.parse>) {
  return [v.type_id, v.branch_id, v.name, emptyToNull(v.manufacturer), emptyToNull(v.model), emptyToNull(v.serial_no), emptyToNull(v.purchase_date),
    emptyToNull(v.supplier), emptyToNull(v.purchase_cost), emptyToNull(v.custodian_employee_id), v.condition, Number(v.quantity), emptyToNull(v.notes)];
}

export async function registerAsset(regionCode: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = assetSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  if (!region) return fail("Region not found.");
  if (!ctx.can("equipment.manage", region.id)) return fail("You do not have permission to register equipment.");
  let id: string;
  try {
    id = await withUser(ctx.userId, async (tx) => {
      const r = await tx.one<{ id: string }>(
        `insert into assets (type_id, region_id, branch_id, name, manufacturer, model, serial_no, purchase_date, supplier, purchase_cost, custodian_employee_id, condition, quantity, notes)
         values ($1,$14,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`, [...cols(parsed.data), region.id]);
      const photo = fd.get("photo");
      if (photo instanceof File && photo.size > 0) {
        const f = await saveFile({ tx, userId: ctx.userId, regionId: region.id, regionCode: region.code, kind: "asset_photo", readPerm: "equipment.read",
          originalName: photo.name, buffer: Buffer.from(await photo.arrayBuffer()), allow: ["image"] });
        await tx.rows(`update assets set photo_file_id = $2 where id = $1`, [r!.id, f.id]);
      }
      return r!.id;
    });
  } catch (e) { return e instanceof UploadError ? fail(e.message, { photo: e.message }, values) : bad(e, values); }
  refresh(id, region.code);
  redirect(`/r/${region.code}/equipment/${id}`);
}

export async function updateAsset(assetId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = assetSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  let code = "";
  try {
    await withUser(ctx.userId, async (tx) => {
      const a = await assetCtx(tx, assetId);
      if (!a) throw new Error("row-level security: not found");
      code = a.code;
      const r = await tx.client.query(
        `update assets set branch_id=$2, name=$3, manufacturer=$4, model=$5, serial_no=$6, purchase_date=$7, supplier=$8, purchase_cost=$9, custodian_employee_id=$10, condition=$11, quantity=$12, notes=$13 where id=$1`,
        [assetId, parsed.data.branch_id, parsed.data.name, emptyToNull(parsed.data.manufacturer), emptyToNull(parsed.data.model), emptyToNull(parsed.data.serial_no),
          emptyToNull(parsed.data.purchase_date), emptyToNull(parsed.data.supplier), emptyToNull(parsed.data.purchase_cost), emptyToNull(parsed.data.custodian_employee_id),
          parsed.data.condition, Number(parsed.data.quantity), emptyToNull(parsed.data.notes)]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
      const photo = fd.get("photo");
      if (photo instanceof File && photo.size > 0) {
        const f = await saveFile({ tx, userId: ctx.userId, regionId: a.region_id, regionCode: a.code, kind: "asset_photo", readPerm: "equipment.read",
          originalName: photo.name, buffer: Buffer.from(await photo.arrayBuffer()), allow: ["image"] });
        await tx.rows(`update assets set photo_file_id = $2 where id = $1`, [assetId, f.id]);
      }
    });
  } catch (e) { return e instanceof UploadError ? fail(e.message, { photo: e.message }, values) : bad(e, values); }
  refresh(assetId, code);
  redirect(`/r/${code}/equipment/${assetId}`);
}

export async function setAssetStatus(assetId: string, status: "available" | "out_of_service" | "disposed", _p: ActionState, _fd: FormData): Promise<ActionState> {
  if (!statusSchema.safeParse({ status }).success) return fail("Invalid status.");
  const ctx = await requireContext();
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      const a = await assetCtx(tx, assetId);
      if (!a) throw new Error("row-level security: not found");
      if (status === "disposed" || status === "out_of_service") {
        const active = await tx.one<{ n: string }>(`select count(*)::text as n from asset_reservations where asset_id = $1 and released_at is null and upper(period) > app.today_riyadh()`, [assetId]);
        if (Number(active!.n) > 0) throw new Error("Release the equipment from its projects first.");
      }
      const r = await tx.client.query(`update assets set status = $2 where id = $1`, [assetId, status]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
      return a.code;
    });
    refresh(assetId, code);
    return ok(status === "available" ? "Marked available." : status === "out_of_service" ? "Marked out of service." : "Disposed.");
  } catch (e) { return e instanceof Error && /Release the equipment/.test(e.message) ? fail(e.message) : bad(e); }
}

/* ------------------------------------------------------------------ certificates */
export async function addCertificate(assetId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = certSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      const a = await assetCtx(tx, assetId);
      if (!a) throw new Error("row-level security: not found");
      let fileId: string | null = null;
      const file = fd.get("file");
      if (file instanceof File && file.size > 0)
        fileId = (await saveFile({ tx, userId: ctx.userId, regionId: a.region_id, regionCode: a.code, kind: "asset_certificate", readPerm: "equipment.read",
          originalName: file.name, buffer: Buffer.from(await file.arrayBuffer()), allow: ["pdf", "image"] })).id;
      await tx.rows(`insert into asset_certificates (asset_id, kind, cert_number, issued_on, expires_on, issuer, file_id) values ($1,$2,$3,$4,$5,$6,$7)`,
        [assetId, parsed.data.kind, emptyToNull(parsed.data.cert_number), parsed.data.issued_on, parsed.data.expires_on, emptyToNull(parsed.data.issuer), fileId]);
      return a.code;
    });
    refresh(assetId, code);
    return ok("Certificate recorded. Due dates updated.");
  } catch (e) { return e instanceof UploadError ? fail(e.message, { file: e.message }, values) : bad(e, values); }
}

export async function deleteCertificate(assetId: string, certId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    const out = await withUser(ctx.userId, async (tx) => {
      const c = await tx.one<{ file_id: string | null; storage_path: string | null }>(
        `select c.file_id, f.storage_path from asset_certificates c left join files f on f.id = c.file_id where c.id = $1 and c.asset_id = $2`, [certId, assetId]);
      if (!c) throw new Error("row-level security: not found");
      await tx.rows(`delete from asset_certificates where id = $1`, [certId]);
      if (c.file_id) await tx.rows(`delete from files where id = $1`, [c.file_id]);
      return { path: c.storage_path, a: await assetCtx(tx, assetId) };
    });
    if (out.path) await removeStored(out.path);
    if (out.a) refresh(assetId, out.a.code);
    return ok("Removed. Due dates recalculated.");
  } catch (e) { return bad(e); }
}

/* ------------------------------------------------------------------ maintenance */
export async function openMaintenance(assetId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = maintSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      const a = await assetCtx(tx, assetId);
      if (!a) throw new Error("row-level security: not found");
      await tx.rows(`insert into asset_maintenance (asset_id, kind, description, vendor) values ($1,$2,$3,$4)`, [assetId, parsed.data.kind, parsed.data.description, emptyToNull(parsed.data.vendor)]);
      return a.code;
    });
    refresh(assetId, code);
    return ok("Opened. The item is now out of service until you close it.");
  } catch (e) { return bad(e, values); }
}

export async function closeMaintenance(assetId: string, maintId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const cost = String(fd.get("cost") ?? "").trim();
  if (cost && !/^\d{1,10}(\.\d{1,2})?$/.test(cost)) return fail("Enter the cost as a number.", { cost: "Enter a cost like 120.00" }, { cost });
  const ctx = await requireContext();
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`update asset_maintenance set status = 'done', cost = $3 where id = $1 and asset_id = $2 and status = 'open'`, [maintId, assetId, emptyToNull(cost)]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
      return (await assetCtx(tx, assetId))?.code ?? "";
    });
    refresh(assetId, code);
    return ok("Closed. The item is available again (add a new certificate if it was calibrated or inspected).");
  } catch (e) { return bad(e); }
}

/* ------------------------------------------------------------------ allocation to projects */
export async function allocateAsset(projectId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = allocSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      const p = await tx.one<{ code: string }>(`select rg.code from projects p join regions rg on rg.id = p.region_id where p.id = $1`, [projectId]);
      if (!p) throw new Error("row-level security: not found");
      await tx.rows(`insert into asset_reservations (asset_id, project_id, period, note) values ($1,$2,daterange($3::date,$4::date,'[]'),$5)`,
        [parsed.data.asset_id, projectId, parsed.data.from, parsed.data.to, emptyToNull(parsed.data.note)]);
      return p.code;
    });
    for (const path of [`/r/${code}/projects/${projectId}`, `/r/${code}/equipment`, `/r/${code}/equipment/utilisation`]) revalidatePath(path);
    return ok("Equipment allocated.");
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/no_overlap|conflicting key/.test(msg)) return fail("That equipment is already allocated for part of this period.", { from: "Choose different dates" }, values);
    if (/not available|calibration|inspection|belongs to another region|transfer in progress|planned or running/.test(msg)) return fail(msg.charAt(0).toUpperCase() + msg.slice(1), undefined, values);
    return bad(e, values);
  }
}

export async function releaseAllocation(projectId: string, resId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`update asset_reservations set released_at = now() where id = $1 and project_id = $2 and released_at is null`, [resId, projectId]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
      return (await tx.one<{ code: string }>(`select rg.code from projects p join regions rg on rg.id = p.region_id where p.id = $1`, [projectId]))?.code ?? "";
    });
    for (const path of [`/r/${code}/projects/${projectId}`, `/r/${code}/equipment`]) revalidatePath(path);
    return ok("Released.");
  } catch (e) { return bad(e); }
}

/* ------------------------------------------------------------------ transfers */
export async function requestTransfer(assetId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = transferSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      const a = await assetCtx(tx, assetId);
      if (!a) throw new Error("row-level security: not found");
      await tx.rows(`insert into asset_transfers (asset_id, to_region_id, reason) values ($1,$2,$3)`, [assetId, parsed.data.to_region_id, emptyToNull(parsed.data.reason)]);
      await tx.rows(`select app.notify_role('super_admin', 'equipment.transfer', $1, $2, 'asset', $3)`, [`Transfer requested: ${a.tag}`, a.name, assetId]);
      return a.code;
    });
    refresh(assetId, code);
    return ok("Transfer requested. Head Office will review it.");
  } catch (e) { return /duplicate key|one_open/.test(String(e)) ? fail("This item already has an open transfer.") : bad(e, values); }
}

async function moveTransfer(transferId: string, to: "approved" | "rejected" | "cancelled" | "received", extra: { note?: string; branch?: string } = {}) {
  const ctx = await requireContext();
  return withUser(ctx.userId, async (tx) => {
    const r = await tx.one<{ asset_id: string }>(
      `update asset_transfers set status = $2, decision_note = coalesce(nullif($3,''), decision_note), received_branch_id = coalesce($4::uuid, received_branch_id)
        where id = $1 returning asset_id`, [transferId, to, extra.note ?? "", extra.branch ?? null]);
    if (!r) throw new Error("row-level security: not allowed");
    const t = await tx.one<{ tag: string; name: string; from_id: string; to_id: string; from_name: string; to_name: string }>(
      `select t.asset_tag as tag, t.asset_name as name, t.from_region_id as from_id, t.to_region_id as to_id, t.from_region_name as from_name, t.to_region_name as to_name
         from asset_transfers t where t.id = $1`, [transferId]);
    // Tell the people who have to act next: the receiving region once it is approved, the requesting region if it is rejected.
    const tell = async (regionId: string, title: string, body: string) =>
      tx.rows(`select app.notify(ur.user_id, null, 'equipment.transfer', $2, $3, 'asset_transfer', $4)
                 from (select distinct ur.user_id from user_roles ur join roles r on r.id = ur.role_id where ur.region_id = $1 and r.key in ('branch_manager','branch_admin')) ur`,
        [regionId, title, body, transferId]);
    if (to === "approved") await tell(t!.to_id, `Equipment arriving: ${t!.tag}`, `${t!.name} from ${t!.from_name}. Confirm receipt when it arrives.`);
    if (to === "rejected") await tell(t!.from_id, `Transfer rejected: ${t!.tag}`, extra.note ?? "");
    return { assetId: r.asset_id, t: t! };
  });
}
const refreshTransfer = (assetId: string) => { for (const p of ["/admin/equipment", "/admin/equipment/transfers"]) revalidatePath(p); revalidatePath("/", "layout"); void assetId; };

export async function approveTransfer(id: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  try { const x = await moveTransfer(id, "approved"); refreshTransfer(x.assetId); return ok("Approved. The receiving region can now confirm receipt."); } catch (e) { return bad(e); }
}
export async function rejectTransfer(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const note = String(fd.get("note") ?? "").trim();
  if (note.length < 5) return fail("Give the requesting region a reason.", { note: "Enter a short reason" }, { note });
  try { const x = await moveTransfer(id, "rejected", { note }); refreshTransfer(x.assetId); return ok("Rejected."); } catch (e) { return bad(e, { note }); }
}
export async function cancelTransfer(id: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  try { const x = await moveTransfer(id, "cancelled"); refreshTransfer(x.assetId); return ok("Cancelled."); } catch (e) { return bad(e); }
}
export async function receiveTransfer(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const branch = String(fd.get("branch_id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(branch)) return fail("Choose the receiving city.", { branch_id: "Select a city" });
  try { const x = await moveTransfer(id, "received", { branch }); refreshTransfer(x.assetId); return ok("Received. The item is now in your register."); } catch (e) { return bad(e); }
}

/* ------------------------------------------------------------------ catalogue (Head Office) */
export async function updateEquipmentType(typeId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const interval = String(fd.get("interval_days") ?? "").trim();
  const cal = fd.get("requires_calibration") === "on"; const insp = fd.get("requires_inspection") === "on";
  if (!/^\d{1,4}$/.test(interval) || Number(interval) < 1) return fail("Enter the interval in days.", { interval_days: "Whole days, at least 1" }, { interval_days: interval });
  const ctx = await requireContext();
  try {
    await withUser(ctx.userId, async (tx) => {
      const r = await tx.client.query(`update equipment_types set requires_calibration = $2, requires_inspection = $3, interval_days = $4 where id = $1`, [typeId, cal, insp, Number(interval)]);
      if (!r.rowCount) throw new Error("row-level security: not allowed");
    });
    revalidatePath("/admin/equipment/catalogue");
    return ok("Saved.");
  } catch (e) { return bad(e); }
}

void isRedirect;
