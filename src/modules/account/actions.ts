"use server";

import { withUser } from "@/lib/db";
import { getAuthContext } from "@/lib/session";

/**
 * Called by the browser right after Better Auth changed the password. The flag is only cleared when the credential
 * really changed after the administrator issued the temporary password, so it cannot be skipped by calling this alone.
 */
export async function markPasswordChanged(): Promise<{ ok: boolean }> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false };
  return withUser(ctx.userId, async (tx) => {
    const r = await tx.one<{ changed: boolean }>(
      `select (p.password_reset_at is null or a."updatedAt" > p.password_reset_at) as changed
         from profiles p join account a on a."userId" = p.user_id and a."providerId" = 'credential'
        where p.user_id = $1`, [ctx.userId]);
    if (!r?.changed) return { ok: false };
    await tx.rows(`update profiles set must_change_password = false, password_reset_at = null where user_id = $1`, [ctx.userId]);
    return { ok: true };
  });
}
