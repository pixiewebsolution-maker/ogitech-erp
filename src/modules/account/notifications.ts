"use server";

import { revalidatePath } from "next/cache";
import { withUser } from "@/lib/db";
import { ok, type ActionState } from "@/lib/actions";
import { requireContext } from "@/lib/session";

export async function markAllNotificationsRead(_p: ActionState, _fd: FormData): Promise<ActionState> {
  const ctx = await requireContext();
  await withUser(ctx.userId, (tx) => tx.rows(`update notifications set read_at = now() where user_id = $1 and read_at is null`, [ctx.userId]));
  revalidatePath("/client", "layout");
  return ok("All notifications marked as read.");
}
