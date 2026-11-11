"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/lib/db";
import { dbMessage, emptyToNull, fail, fieldErrors, formValues, ok, type ActionState } from "@/lib/actions";
import { requireContext } from "@/lib/session";

const time = z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM")]);
const recordSchema = z.object({ check_in: time, check_out: time, note: z.string().trim().max(200) });

/** Manual correction by attendance administrators. Times are entered in Riyadh time. */
export async function recordAttendance(employeeId: string, date: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail("Invalid date.");
  const values = formValues(fd);
  const parsed = recordSchema.safeParse(values);
  if (!parsed.success) return fail("Check the times.", fieldErrors(parsed.error), values);
  const v = parsed.data;
  if (!v.check_in && !v.check_out) return fail("Enter a check-in or check-out time.", { check_in: "Enter a time" }, values);
  const ctx = await requireContext();
  try {
    const msg = await withUser(ctx.userId, async (tx) => {
      const emp = await tx.one<{ region_id: string; code: string }>(
        `select e.region_id, r.code from employees e join regions r on r.id = e.region_id where e.id = $1`, [employeeId]);
      if (!emp) return "Employee not found.";
      if (!ctx.can("attendance.manage", emp.region_id)) return "You do not have permission to record attendance.";
      const ts = (t: string) => (t ? `${date} ${t}` : null);
      await tx.rows(
        `insert into attendance (employee_id, work_date, check_in, check_out, source, note, recorded_by)
         values ($1, $2::date, ($3::text)::timestamp at time zone 'Asia/Riyadh', ($4::text)::timestamp at time zone 'Asia/Riyadh', 'manual', $5, $6)
         on conflict (employee_id, work_date) do update set
           check_in = coalesce(excluded.check_in, attendance.check_in), check_out = coalesce(excluded.check_out, attendance.check_out),
           source = 'manual', note = coalesce(excluded.note, attendance.note), recorded_by = excluded.recorded_by`,
        [employeeId, date, ts(v.check_in), ts(v.check_out), emptyToNull(v.note), ctx.userId]);
      revalidatePath(`/r/${emp.code}/attendance`);
      return null;
    });
    return msg ? fail(msg, undefined, values) : ok("Saved.");
  } catch (e) { return fail(/check_out >= check_in|attendance_check/.test(String(e)) ? "Check-out must be after check-in." : dbMessage(e), undefined, values); }
}

/** Self check-in from the mobile portal. The database only allows today's row for the employee's own record. */
export async function checkIn(_p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    const msg = await withUser(ctx.userId, async (tx) => {
      const emp = await tx.one<{ id: string }>(`select id from employees where user_id = $1 and status in ('active','on_leave')`, [ctx.userId]);
      if (!emp) return "Your account is not linked to an active employee record.";
      const row = await tx.one<{ id: string }>(
        `insert into attendance (employee_id, work_date, check_in, source) values ($1, app.today_riyadh(), now(), 'self')
         on conflict (employee_id, work_date) do nothing returning id`, [emp.id]);
      return row ? null : "You have already checked in today.";
    });
    revalidatePath("/me");
    return msg ? fail(msg) : ok("Checked in.");
  } catch (e) { return fail(dbMessage(e)); }
}

export async function checkOut(_p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  try {
    const msg = await withUser(ctx.userId, async (tx) => {
      const row = await tx.one<{ id: string }>(
        `update attendance a set check_out = now()
          from employees e
         where e.user_id = $1 and a.employee_id = e.id and a.work_date = app.today_riyadh()
           and a.check_in is not null and a.check_out is null returning a.id`, [ctx.userId]);
      return row ? null : "There is no open check-in for today.";
    });
    revalidatePath("/me");
    return msg ? fail(msg) : ok("Checked out.");
  } catch (e) { return fail(dbMessage(e)); }
}
