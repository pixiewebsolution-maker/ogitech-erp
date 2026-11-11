"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hashPassword } from "better-auth/crypto";
import { randomUUID } from "node:crypto";
import { withUser, type Tx } from "@/lib/db";
import { authorize, dbMessage, emptyToNull, fail, fieldErrors, formValues, ok, temporaryPassword, type ActionState } from "@/lib/actions";
import { removeStored, saveFile, UploadError } from "@/lib/storage";
import { getRegion } from "@/lib/regions";
import { requireContext } from "@/lib/session";
import { certificationSchema, documentSchema, employeeSchema, skillSchema, transferSchema } from "./schema";

type EmpRef = { id: string; region_id: string; region_code: string; user_id: string | null; full_name: string; email: string | null; designation_id: string };

async function loadRef(tx: Tx, id: string): Promise<EmpRef | undefined> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
  return tx.one<EmpRef>(
    `select e.id, e.region_id, r.code as region_code, e.user_id, e.full_name, e.email, e.designation_id
       from employees e join regions r on r.id = e.region_id where e.id = $1`, [id]);
}

const refresh = (e: EmpRef) => {
  revalidatePath(`/r/${e.region_code}/employees`);
  revalidatePath(`/r/${e.region_code}/employees/${e.id}`);
  revalidatePath("/admin/employees");
};

/* ------------------------------------------------------------------ create / update */
export async function createEmployee(regionCode: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx0 = await requireContext();
  const region = await getRegion(ctx0.userId, regionCode);
  if (!region) return fail("Region not found.");
  const g = await authorize("employee.manage", region.id);
  if ("state" in g) return g.state;

  const values = formValues(fd);
  const parsed = employeeSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const v = parsed.data;

  let newId: string;
  try {
    newId = await withUser(g.ctx.userId, async (tx) => {
      const row = await tx.one<{ id: string }>(
        `insert into employees (full_name, designation_id, department_id, region_id, branch_id, email, mobile, joining_date, status, reporting_manager_id, qualifications)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
        [v.full_name, v.designation_id, v.department_id, region.id, v.branch_id, emptyToNull(v.email), emptyToNull(v.mobile),
          emptyToNull(v.joining_date), v.status, emptyToNull(v.reporting_manager_id), emptyToNull(v.qualifications)]);
      const photo = fd.get("photo");
      if (photo instanceof File && photo.size > 0) {
        const f = await saveFile({ tx, userId: g.ctx.userId, regionId: region.id, regionCode: region.code, kind: "employee_photo",
          readPerm: "employee.read", originalName: photo.name, buffer: Buffer.from(await photo.arrayBuffer()), allow: ["image"] });
        await tx.rows(`update employees set photo_file_id = $1 where id = $2`, [f.id, row!.id]);
      }
      return row!.id;
    });
  } catch (e) {
    return fail(e instanceof UploadError ? e.message : dbMessage(e), e instanceof UploadError ? { photo: e.message } : undefined, values);
  }
  revalidatePath(`/r/${region.code}/employees`);
  redirect(`/r/${region.code}/employees/${newId}`);
}

export async function updateEmployee(employeeId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const ctx0 = await requireContext();
  const ref = await withUser(ctx0.userId, (tx) => loadRef(tx, employeeId));
  if (!ref) return fail("Employee not found.");
  const g = await authorize("employee.manage", ref.region_id);
  if ("state" in g) return g.state;

  const values = formValues(fd);
  const parsed = employeeSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const v = parsed.data;
  if (v.reporting_manager_id === employeeId) return fail("Please correct the highlighted fields.", { reporting_manager_id: "An employee cannot report to themself" }, values);

  try {
    await withUser(g.ctx.userId, async (tx) => {
      await tx.rows(
        `update employees set full_name=$2, designation_id=$3, department_id=$4, branch_id=$5, email=$6, mobile=$7, joining_date=$8,
                status=$9, reporting_manager_id=$10, qualifications=$11 where id=$1`,
        [employeeId, v.full_name, v.designation_id, v.department_id, v.branch_id, emptyToNull(v.email), emptyToNull(v.mobile),
          emptyToNull(v.joining_date), v.status, emptyToNull(v.reporting_manager_id), emptyToNull(v.qualifications)]);
      const photo = fd.get("photo");
      if (photo instanceof File && photo.size > 0) {
        const f = await saveFile({ tx, userId: g.ctx.userId, regionId: ref.region_id, regionCode: ref.region_code, kind: "employee_photo",
          readPerm: "employee.read", originalName: photo.name, buffer: Buffer.from(await photo.arrayBuffer()), allow: ["image"] });
        await tx.rows(`update employees set photo_file_id = $1 where id = $2`, [f.id, employeeId]);
      }
      // a departed employee must not keep a working login
      if (["resigned", "terminated"].includes(v.status) && ref.user_id) {
        await tx.rows(`update profiles set is_active = false where user_id = $1`, [ref.user_id]);
        await tx.rows(`delete from session where "userId" = $1`, [ref.user_id]);
      }
    });
  } catch (e) {
    return fail(e instanceof UploadError ? e.message : dbMessage(e), e instanceof UploadError ? { photo: e.message } : undefined, values);
  }
  refresh(ref);
  redirect(`/r/${ref.region_code}/employees/${employeeId}`);
}

/* ------------------------------------------------------------------ certifications, skills, documents */
type ChildResult<T> = { state: ActionState; ref?: undefined; out?: undefined } | { ref: EmpRef; out: T; state?: undefined };

async function child<T>(employeeId: string, perm: string, run: (tx: Tx, ref: EmpRef, userId: string) => Promise<T>): Promise<ChildResult<T>> {
  const ctx = await requireContext();
  const ref = await withUser(ctx.userId, (tx) => loadRef(tx, employeeId));
  if (!ref) return { state: fail("Employee not found.") };
  if (!ctx.can(perm, ref.region_id)) return { state: fail("You do not have permission to do this.") };
  const out = await withUser(ctx.userId, (tx) => run(tx, ref, ctx.userId));
  return { ref, out };
}

export async function addCertification(employeeId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = certificationSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const v = parsed.data;
  try {
    const r = await child(employeeId, "employee.manage", (tx) => tx.rows(
      `insert into employee_certifications (employee_id, cert_type, level, cert_number, issuer, issued_on, expires_on)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [employeeId, v.cert_type, emptyToNull(v.level), emptyToNull(v.cert_number), emptyToNull(v.issuer), emptyToNull(v.issued_on), emptyToNull(v.expires_on)]));
    if (!r.ref) return r.state ?? fail("Not found.");
    refresh(r.ref);
    return ok("Certification added.");
  } catch (e) { return fail(dbMessage(e), undefined, values); }
}

export async function deleteCertification(employeeId: string, certId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  try {
    const r = await child(employeeId, "employee.manage", (tx) => tx.rows(`delete from employee_certifications where id = $1 and employee_id = $2`, [certId, employeeId]));
    if (!r.ref) return r.state ?? fail("Not found.");
    refresh(r.ref);
    return ok("Removed.");
  } catch (e) { return fail(dbMessage(e)); }
}

export async function addSkill(employeeId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = skillSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  try {
    const r = await child(employeeId, "employee.manage", (tx) => tx.rows(
      `insert into employee_skills (employee_id, skill, proficiency) values ($1,$2,$3)
       on conflict (employee_id, skill) do update set proficiency = excluded.proficiency`,
      [employeeId, parsed.data.skill, parsed.data.proficiency]));
    if (!r.ref) return r.state ?? fail("Not found.");
    refresh(r.ref);
    return ok("Skill saved.");
  } catch (e) { return fail(dbMessage(e), undefined, values); }
}

export async function deleteSkill(employeeId: string, skillId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  try {
    const r = await child(employeeId, "employee.manage", (tx) => tx.rows(`delete from employee_skills where id = $1 and employee_id = $2`, [skillId, employeeId]));
    if (!r.ref) return r.state ?? fail("Not found.");
    refresh(r.ref);
    return ok("Removed.");
  } catch (e) { return fail(dbMessage(e)); }
}

export async function uploadDocument(employeeId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = documentSchema.safeParse(values);
  const file = fd.get("file");
  const errors = parsed.success ? {} : fieldErrors(parsed.error);
  if (!(file instanceof File) || file.size === 0) errors.file = "Choose a PDF or image";
  if (Object.keys(errors).length || !parsed.success) return fail("Please correct the highlighted fields.", errors, values);
  const v = parsed.data;
  try {
    const r = await child(employeeId, "employee.documents", async (tx, ref, userId) => {
      const f = await saveFile({ tx, userId, regionId: ref.region_id, regionCode: ref.region_code, kind: "employee_document",
        readPerm: "employee.documents", originalName: (file as File).name, buffer: Buffer.from(await (file as File).arrayBuffer()), allow: ["pdf", "image"] });
      await tx.rows(
        `insert into employee_documents (employee_id, doc_type, title, doc_number, expires_on, file_id) values ($1,$2,$3,$4,$5,$6)`,
        [employeeId, v.doc_type, v.title, emptyToNull(v.doc_number), emptyToNull(v.expires_on), f.id]);
    });
    if (!r.ref) return r.state ?? fail("Not found.");
    refresh(r.ref);
    return ok("Document uploaded.");
  } catch (e) {
    return e instanceof UploadError ? fail(e.message, { file: e.message }, values) : fail(dbMessage(e), undefined, values);
  }
}

export async function deleteDocument(employeeId: string, docId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  try {
    const r = await child(employeeId, "employee.documents", async (tx) => {
      const doc = await tx.one<{ file_id: string; storage_path: string }>(
        `select d.file_id, f.storage_path from employee_documents d join files f on f.id = d.file_id where d.id = $1 and d.employee_id = $2`, [docId, employeeId]);
      if (!doc) return null;
      await tx.rows(`delete from employee_documents where id = $1`, [docId]);
      await tx.rows(`delete from files where id = $1`, [doc.file_id]);
      return doc.storage_path;
    });
    if (!r.ref) return r.state ?? fail("Not found.");
    if (r.out) await removeStored(r.out);
    refresh(r.ref);
    return ok("Removed.");
  } catch (e) { return fail(dbMessage(e)); }
}

/* ------------------------------------------------------------------ transfer between regions (Super Admin) */
export async function transferEmployee(employeeId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = transferSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const v = parsed.data;
  const ctx = await requireContext();
  if (!ctx.can("employee.transfer", null)) return fail("Only Super Admin can transfer employees between regions.");
  try {
    const result = await withUser(ctx.userId, async (tx) => {
      const cur = await tx.one<{ region_id: string; branch_id: string; user_id: string | null; full_name: string; region_code: string }>(
        `select e.region_id, e.branch_id, e.user_id, e.full_name, r.code as region_code from employees e join regions r on r.id = e.region_id where e.id = $1`, [employeeId]);
      if (!cur) return "Employee not found.";
      if (cur.region_id === v.to_region_id) return "Choose a different region.";
      const dest = await tx.one<{ code: string }>(`select code from regions where id = $1`, [v.to_region_id]);
      if (!dest) return "Destination region not found.";
      await tx.rows(`update employees set region_id = $2, branch_id = $3, reporting_manager_id = null where id = $1`, [employeeId, v.to_region_id, v.to_branch_id]);
      await tx.rows(
        `insert into employee_transfers (employee_id, from_region_id, to_region_id, region_id, from_branch_id, to_branch_id, effective_date, reason, performed_by)
         values ($1,$2,$3,$3,$4,$5,$6,$7,$8)`,
        [employeeId, cur.region_id, v.to_region_id, cur.branch_id, v.to_branch_id, v.effective_date, emptyToNull(v.reason), ctx.userId]);
      if (cur.user_id) {
        // the login follows the person: regional role assignments move to the new region
        await tx.rows(`update user_roles set region_id = $2 where user_id = $1 and region_id = $3`, [cur.user_id, v.to_region_id, cur.region_id]);
        await tx.rows(`select app.notify($1, $2, 'employee.transferred', 'You have been transferred', $3, 'employee', $4)`,
          [cur.user_id, v.to_region_id, `Your region is now ${dest.code}.`, employeeId]);
      }
      return { to: dest.code, from: cur.region_code };
    });
    if (typeof result === "string") return fail(result, undefined, values);
    revalidatePath(`/r/${result.from}/employees`);
    revalidatePath(`/r/${result.to}/employees`);
    revalidatePath("/admin/employees");
    redirect(`/r/${result.to}/employees/${employeeId}`);
  } catch (e) {
    if (isRedirect(e)) throw e;
    return fail(dbMessage(e), undefined, values);
  }
}

function isRedirect(e: unknown) {
  return typeof e === "object" && e !== null && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT");
}

/* ------------------------------------------------------------------ sign-in account for an employee (Super Admin) */
export async function createLogin(employeeId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  if (!ctx.can("user.manage", null)) return fail("Only Super Admin can create sign-in accounts.");
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail("Enter a valid email address.", { email: "Enter a valid email address" }, { email });
  const pw = temporaryPassword();
  try {
    const done = await withUser(ctx.userId, async (tx) => {
      const emp = await tx.one<{ id: string; full_name: string; user_id: string | null; region_id: string; role_id: string; status: string }>(
        `select e.id, e.full_name, e.user_id, e.region_id, d.role_id, e.status from employees e join designations d on d.id = e.designation_id where e.id = $1`, [employeeId]);
      if (!emp) return "Employee not found.";
      if (emp.user_id) return "This employee already has a sign-in account.";
      if (["resigned", "terminated"].includes(emp.status)) return "A departed employee cannot have a sign-in account.";
      const exists = await tx.one(`select 1 from "user" where lower(email) = $1`, [email]);
      if (exists) return "That email address is already used by another account.";
      const id = randomUUID();
      await tx.rows(`insert into "user" (id, name, email, "emailVerified") values ($1,$2,$3,true)`, [id, emp.full_name, email]);
      await tx.rows(`insert into account (id, "accountId", "providerId", "userId", password, "updatedAt") values ($1,$2,'credential',$2,$3,now())`,
        [randomUUID(), id, await hashPassword(pw)]);
      await tx.rows(`insert into profiles (user_id, full_name, created_by, must_change_password, password_reset_at) values ($1,$2,$3,true,now())`, [id, emp.full_name, ctx.userId]);
      await tx.rows(`insert into user_roles (user_id, role_id, region_id, assigned_by) values ($1,$2,$3,$4)`, [id, emp.role_id, emp.region_id, ctx.userId]);
      await tx.rows(`update employees set user_id = $2, email = coalesce(email, $3) where id = $1`, [employeeId, id, email]);
      return null;
    });
    if (done) return fail(done, { email: done }, { email });
    // Deliberately NOT revalidating this page: a refresh would replace this form and erase the one-time password.
    // The account panel updates the next time the page is opened.
    return ok(`Sign-in account created for ${email}. Copy the temporary password now; it cannot be shown again.`, { secret: { label: "Temporary password", value: pw } });
  } catch (e) { return fail(dbMessage(e), undefined, { email }); }
}

export async function resetPassword(employeeId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  if (!ctx.can("user.manage", null)) return fail("Only Super Admin can reset passwords.");
  const pw = temporaryPassword();
  try {
    const msg = await withUser(ctx.userId, async (tx) => {
      const emp = await tx.one<{ user_id: string | null }>(`select user_id from employees where id = $1`, [employeeId]);
      if (!emp?.user_id) return "This employee has no sign-in account.";
      await tx.rows(`update account set password = $2, "updatedAt" = now() where "userId" = $1 and "providerId" = 'credential'`, [emp.user_id, await hashPassword(pw)]);
      await tx.rows(`update profiles set must_change_password = true, password_reset_at = now() where user_id = $1`, [emp.user_id]);
      await tx.rows(`delete from session where "userId" = $1`, [emp.user_id]);
      await tx.rows(`select app.audit_event('auth.password_reset', null, jsonb_build_object('employee_id', $1::text))`, [employeeId]);
      return null;
    });
    if (msg) return fail(msg);
    return ok("Password reset. All sessions for this user were signed out.", { secret: { label: "Temporary password", value: pw } });
  } catch (e) { return fail(dbMessage(e)); }
}

export async function setAccountActive(employeeId: string, active: boolean, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  if (!ctx.can("user.manage", null)) return fail("Only Super Admin can change account status.");
  try {
    const msg = await withUser(ctx.userId, async (tx) => {
      const emp = await tx.one<{ user_id: string | null; status: string }>(`select user_id, status from employees where id = $1`, [employeeId]);
      if (!emp?.user_id) return "This employee has no sign-in account.";
      if (active && ["resigned", "terminated"].includes(emp.status)) return "A departed employee's account cannot be re-enabled.";
      if (emp.user_id === ctx.userId) return "You cannot disable your own account.";
      await tx.rows(`update profiles set is_active = $2 where user_id = $1`, [emp.user_id, active]);
      if (!active) await tx.rows(`delete from session where "userId" = $1`, [emp.user_id]);
      return null;
    });
    if (msg) return fail(msg);
    const ref = await withUser(ctx.userId, (tx) => loadRef(tx, employeeId));
    if (ref) refresh(ref);
    return ok(active ? "Account enabled." : "Account disabled and signed out.");
  } catch (e) { return fail(dbMessage(e)); }
}
