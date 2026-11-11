import type { Metadata } from "next";
import Link from "next/link";
import { getAuthContext, homeFor } from "@/lib/session";
import { redirect } from "next/navigation";
import { SecurityPanels } from "./security-panels";

export const metadata: Metadata = { title: "Account security" };

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  const sp = await searchParams;
  const mandatory = ctx.roles.some((r) => r.requires2fa);
  return (
    <div className="mx-auto min-h-dvh max-w-[640px] px-4 py-8 sm:px-6">
      <p className="font-display text-lg font-bold tracking-[0.08em] text-ink">OAGI&nbsp;TECH</p>
      <h1 className="mt-6 text-[28px] font-semibold text-ink">Account security</h1>
      <p className="mt-1 text-sm text-ink-2">{ctx.name} · {ctx.email}</p>
      {ctx.mustChangePassword && (
        <p role="status" className="mt-5 rounded-panel border border-watch/30 bg-watch-soft px-4 py-3 text-sm text-watch">
          Your administrator issued you a temporary password. Choose your own password to continue.
        </p>
      )}
      {ctx.needs2faSetup && sp.setup && !ctx.mustChangePassword && (
        <p role="status" className="mt-5 rounded-panel border border-watch/30 bg-watch-soft px-4 py-3 text-sm text-watch">
          Your role requires two-factor authentication. Set it up now to continue to the system.
        </p>
      )}
      <SecurityPanels twoFactorEnabled={ctx.twoFactorEnabled} mandatory={mandatory} home={homeFor(ctx)} mustChange={ctx.mustChangePassword} />
      {!ctx.needs2faSetup && !ctx.mustChangePassword && (
        <Link href={homeFor(ctx)} className="mt-8 inline-block text-sm font-medium text-steel underline">
          Back to the system
        </Link>
      )}
    </div>
  );
}
