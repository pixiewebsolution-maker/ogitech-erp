import "server-only";
import { randomBytes } from "node:crypto";
import type { ZodError } from "zod";
import { requireContext, type AuthContext } from "./session";

/** What every server action returns to its form. */
export type ActionState = {
  ok: boolean;
  message?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
  /** One-time secret to show the administrator (e.g. a temporary password). Never persisted. */
  secret?: { label: string; value: string };
} | null;

export const ok = (message?: string, extra?: Partial<NonNullable<ActionState>>): ActionState => ({ ok: true, message, ...extra });
export const fail = (message: string, errors?: Record<string, string>, values?: Record<string, string>): ActionState =>
  ({ ok: false, message, errors, values });

export function fieldErrors(err: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/** Flatten a FormData into plain strings (files are skipped). */
export function formValues(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") out[k] = v;
  return out;
}

/** Signed-in user + permission check for an action. RLS still enforces the same rule in the database. */
export async function authorize(perm: string, regionId: string | null = null): Promise<{ ctx: AuthContext } | { state: ActionState }> {
  const ctx = await requireContext();
  if (!ctx.can(perm, regionId)) return { state: fail("You do not have permission to do this.") };
  return { ctx };
}

/** Human-readable message from a database error (our triggers raise plain sentences). */
export function dbMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/row-level security/i.test(msg)) return "You are not allowed to make this change.";
  if (/duplicate key/i.test(msg)) return "A record with these details already exists.";
  if (/authorised headcount|authorised position|branch does not belong|only Super Admin|immutable/i.test(msg)) return msg.charAt(0).toUpperCase() + msg.slice(1);
  console.error("action failed:", msg);
  return "Something went wrong. Nothing was saved.";
}

/** Temporary password: readable, 12+ characters, shown once to the administrator. */
export function temporaryPassword(): string {
  const b = randomBytes(9).toString("base64url").replace(/[-_]/g, "x");
  return `Oagi-${b.slice(0, 4)}-${b.slice(4, 8)}-${b.slice(8, 12)}`;
}

export const emptyToNull = (v: string | undefined | null) => (v === undefined || v === null || v.trim() === "" ? null : v.trim());
