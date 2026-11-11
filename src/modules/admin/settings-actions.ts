"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/lib/db";
import { dbMessage, fail, fieldErrors, formValues, ok, type ActionState } from "@/lib/actions";
import { requireContext } from "@/lib/session";

const bankSchema = z.object({
  bank: z.string().trim().max(120),
  account_name: z.string().trim().max(160),
  iban: z.union([z.literal(""), z.string().trim().toUpperCase().regex(/^SA\d{2}[A-Z0-9]{18}$/, "A Saudi IBAN is SA followed by 22 characters")]),
});

export async function saveBankDetails(_p: ActionState, fd: FormData): Promise<ActionState> {
  const values = formValues(fd);
  const parsed = bankSchema.safeParse(values);
  if (!parsed.success) return fail("Please correct the highlighted fields.", fieldErrors(parsed.error), values);
  const ctx = await requireContext();
  if (!ctx.can("settings.manage", null)) return fail("Only Super Admin can change settings.");
  try {
    await withUser(ctx.userId, (tx) => tx.rows(
      `insert into settings (key, region_id, value, updated_by) values ('finance.bank_details', null, $1::jsonb, $2)
       on conflict (key, coalesce(region_id, '00000000-0000-0000-0000-000000000000'::uuid)) do update set value = excluded.value, updated_by = excluded.updated_by`,
      [JSON.stringify(parsed.data), ctx.userId]));
    revalidatePath("/admin/settings");
    revalidatePath("/client/invoices", "layout");
    return ok("Saved. Clients now see these details on unpaid invoices.");
  } catch (e) { return fail(dbMessage(e), undefined, values); }
}
