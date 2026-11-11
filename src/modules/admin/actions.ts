"use server";

import { revalidatePath } from "next/cache";
import { hashPassword } from "better-auth/crypto";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { withUser } from "@/lib/db";
import { dbMessage, fail, fieldErrors, formValues, ok, temporaryPassword, type ActionState } from "@/lib/actions";
import { requireContext } from "@/lib/session";

/* ------------------------------------------------------------------ user accounts (Super Admin) */
const accountSchema = z.object({
  full_name: z.string().trim().min(2, "Enter the full name").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  role: z.enum(["super_admin", "accounts_manager", "accounts_officer"], { message: "Select a role" }),
});

/** Head Office accounts (Super Admin, Accounts). Regional staff get their login from their employee record. */
export async function createHeadOfficeAccount(_p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = accountSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const v = parsed.data;
  const ctx = await requireContext();
  if (!ctx.can("user.manage", null)) return fail("Only Super Admin can create accounts.");
  const pw = temporaryPassword();
  try {
    const msg = await withUser(ctx.userId, async (tx) => {
      if (await tx.one(`select 1 from "user" where lower(email) = $1`, [v.email])) return "That email address is already used by another account.";
      const id = randomUUID();
      await tx.rows(`insert into "user" (id, name, email, "emailVerified") values ($1,$2,$3,true)`, [id, v.full_name, v.email]);
      await tx.rows(`insert into account (id, "accountId", "providerId", "userId", password, "updatedAt") values ($1,$2,'credential',$2,$3,now())`,
        [randomUUID(), id, await hashPassword(pw)]);
      await tx.rows(`insert into profiles (user_id, full_name, created_by, must_change_password, password_reset_at) values ($1,$2,$3,true,now())`, [id, v.full_name, ctx.userId]);
      await tx.rows(`insert into user_roles (user_id, role_id, assigned_by) select $1, id, $3 from roles where key = $2`, [id, v.role, ctx.userId]);
      return null;
    });
    if (msg) return fail(msg, { email: msg }, values);
    revalidatePath("/admin/users");
    return ok(`Account created for ${v.email}.`, { secret: { label: "Temporary password", value: pw } });
  } catch (e) { return fail(dbMessage(e), undefined, values); }
}

export async function resetUserPassword(userId: string, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  if (!ctx.can("user.manage", null)) return fail("Only Super Admin can reset passwords.");
  const pw = temporaryPassword();
  try {
    const msg = await withUser(ctx.userId, async (tx) => {
      const acc = await tx.one(`select 1 from account where "userId" = $1 and "providerId" = 'credential'`, [userId]);
      if (!acc) return "User not found.";
      await tx.rows(`update account set password = $2, "updatedAt" = now() where "userId" = $1 and "providerId" = 'credential'`, [userId, await hashPassword(pw)]);
      await tx.rows(`update profiles set must_change_password = true, password_reset_at = now() where user_id = $1`, [userId]);
      await tx.rows(`delete from session where "userId" = $1`, [userId]);
      await tx.rows(`select app.audit_event('auth.password_reset', null, jsonb_build_object('user_id', $1::text))`, [userId]);
      return null;
    });
    if (msg) return fail(msg);
    return ok("Password reset. All sessions for this user were signed out.", { secret: { label: "Temporary password", value: pw } });
  } catch (e) { return fail(dbMessage(e)); }
}

export async function setUserActive(userId: string, active: boolean, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  if (!ctx.can("user.manage", null)) return fail("Only Super Admin can change account status.");
  if (userId === ctx.userId) return fail("You cannot disable your own account.");
  try {
    const msg = await withUser(ctx.userId, async (tx) => {
      if (!active) {
        const target = await tx.one<{ is_admin: boolean }>(
          `select exists (select 1 from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = $1 and r.key = 'super_admin') as is_admin`, [userId]);
        if (target?.is_admin) {
          const others = await tx.one<{ n: string }>(
            `select count(*)::text as n from user_roles ur join roles r on r.id = ur.role_id join profiles p on p.user_id = ur.user_id
              where r.key = 'super_admin' and p.is_active and ur.user_id <> $1`, [userId]);
          if (Number(others!.n) === 0) return "This is the last active Super Admin. Create another one first.";
        }
      }
      await tx.rows(`update profiles set is_active = $2 where user_id = $1`, [userId, active]);
      if (!active) await tx.rows(`delete from session where "userId" = $1`, [userId]);
      return null;
    });
    if (msg) return fail(msg);
    revalidatePath("/admin/users");
    return ok(active ? "Account enabled." : "Account disabled and signed out.");
  } catch (e) { return fail(dbMessage(e)); }
}

/* ------------------------------------------------------------------ role / permission matrix */
export async function setRolePermission(roleKey: string, permKey: string, granted: boolean): Promise<{ ok: boolean; message?: string }> {
  const ctx = await requireContext();
  if (!ctx.can("role.manage", null)) return { ok: false, message: "You do not have permission to edit roles." };
  if (roleKey === "super_admin") return { ok: false, message: "Super Admin always holds every permission." };
  try {
    const done = await withUser(ctx.userId, async (tx) => {
      const ids = await tx.one<{ role_id: string; perm_id: string }>(
        `select (select id from roles where key = $1) as role_id, (select id from permissions where key = $2) as perm_id`, [roleKey, permKey]);
      if (!ids?.role_id || !ids.perm_id) return false;
      if (granted) await tx.rows(`insert into role_permissions (role_id, permission_id) values ($1,$2) on conflict do nothing`, [ids.role_id, ids.perm_id]);
      else await tx.rows(`delete from role_permissions where role_id = $1 and permission_id = $2`, [ids.role_id, ids.perm_id]);
      return true;
    });
    revalidatePath("/admin/roles");
    return done ? { ok: true } : { ok: false, message: "Unknown role or permission." };
  } catch (e) { return { ok: false, message: dbMessage(e) }; }
}

/* ------------------------------------------------------------------ authorised headcount */
export async function saveQuotas(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  if (!ctx.can("region.manage", null)) return fail("Only Super Admin can change authorised headcount.");
  const entries: { region: string; designation: string; qty: number }[] = [];
  for (const [k, v] of fd.entries()) {
    const m = /^q_([0-9a-f-]{36})_([0-9a-f-]{36})$/.exec(k);
    if (!m || typeof v !== "string") continue;
    if (!/^\d{1,2}$/.test(v.trim())) return fail("Each quota must be a whole number between 0 and 99.");
    entries.push({ region: m[1], designation: m[2], qty: Number(v) });
  }
  try {
    const msg = await withUser(ctx.userId, async (tx) => {
      for (const e of entries) {
        const cur = await tx.one<{ filled: string }>(
          `select count(*)::text as filled from employees where region_id = $1 and designation_id = $2 and status in ('active','on_leave','suspended')`, [e.region, e.designation]);
        if (Number(cur!.filled) > e.qty) {
          const d = await tx.one<{ name: string; region: string }>(
            `select (select name from designations where id = $2) as name, (select code from regions where id = $1) as region`, [e.region, e.designation]);
          return `${d?.region}: ${d?.name} already has ${cur!.filled} people, so the quota cannot be lowered to ${e.qty}.`;
        }
        await tx.rows(
          `insert into region_positions (region_id, designation_id, authorised_qty) values ($1,$2,$3)
           on conflict (region_id, designation_id) do update set authorised_qty = excluded.authorised_qty
           where region_positions.authorised_qty <> excluded.authorised_qty`, [e.region, e.designation, e.qty]);
      }
      return null;
    });
    if (msg) return fail(msg);
    revalidatePath("/admin/employees");
    return ok("Authorised headcount saved.");
  } catch (e) { return fail(dbMessage(e)); }
}

/* ------------------------------------------------------------------ regions and cities */
const nameSchema = z.object({ name: z.string().trim().min(2, "Enter a name").max(80) });

export async function createRegion(_p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = nameSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  if (!ctx.can("region.manage", null)) return fail("Only Super Admin can create regions.");
  try {
    const code = await withUser(ctx.userId, async (tx) => {
      const next = await tx.one<{ n: number }>(`select coalesce(max(substring(code from 5)::int), 0) + 1 as n from regions`);
      const code = `REG-${String(next!.n).padStart(3, "0")}`;
      const created = await tx.one<{ id: string }>(
        `insert into regions (code, short_code, name, sort_order) values ($1,$2,$3,$4) returning id`,
        [code, `R${next!.n}`, parsed.data.name, next!.n]);
      // a new region starts with the same authorised positions as the first region
      await tx.rows(
        `insert into region_positions (region_id, designation_id, authorised_qty)
         select $1, designation_id, authorised_qty from region_positions
          where region_id = (select id from regions where id <> $1 order by sort_order limit 1)`, [created!.id]);
      return code;
    });
    revalidatePath("/admin/regions");
    return ok(`Region ${code} created with the standard authorised positions. Add its cities below.`);
  } catch (e) { return fail(dbMessage(e), undefined, values); }
}

export async function addBranch(regionId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = nameSchema.safeParse(values);
  if (!parsed.success) return fail("Enter a city name.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  if (!ctx.can("region.manage", null)) return fail("Only Super Admin can add cities.");
  try {
    await withUser(ctx.userId, (tx) => tx.rows(`insert into branches (region_id, name) values ($1,$2)`, [regionId, parsed.data.name]));
    revalidatePath("/admin/regions");
    return ok(`${parsed.data.name} added.`);
  } catch (e) { return fail(dbMessage(e), undefined, values); }
}

export async function setBranchActive(branchId: string, active: boolean, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  if (!ctx.can("region.manage", null)) return fail("Only Super Admin can change cities.");
  try {
    const msg = await withUser(ctx.userId, async (tx) => {
      if (!active) {
        const n = await tx.one<{ n: string }>(`select count(*)::text as n from employees where branch_id = $1 and status in ('active','on_leave','suspended')`, [branchId]);
        if (Number(n!.n) > 0) return `${n!.n} employee(s) are based in this city. Move them first.`;
      }
      await tx.rows(`update branches set is_active = $2 where id = $1 and not is_head_office`, [branchId, active]);
      return null;
    });
    if (msg) return fail(msg);
    revalidatePath("/admin/regions");
    return ok(active ? "City enabled." : "City disabled.");
  } catch (e) { return fail(dbMessage(e)); }
}

export async function setRegionActive(regionId: string, active: boolean, _p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  if (!ctx.can("region.manage", null)) return fail("Only Super Admin can change regions.");
  try {
    const msg = await withUser(ctx.userId, async (tx) => {
      if (!active) {
        const n = await tx.one<{ n: string }>(`select count(*)::text as n from employees where region_id = $1 and status in ('active','on_leave','suspended')`, [regionId]);
        if (Number(n!.n) > 0) return `${n!.n} employee(s) belong to this region. Transfer them first.`;
      }
      await tx.rows(`update regions set is_active = $2 where id = $1`, [regionId, active]);
      return null;
    });
    if (msg) return fail(msg);
    revalidatePath("/admin/regions");
    return ok(active ? "Region enabled." : "Region disabled.");
  } catch (e) { return fail(dbMessage(e)); }
}

