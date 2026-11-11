import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthContext, homeFor } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

function safeNext(value: string | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/login")) return null;
  return value;
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const ctx = await getAuthContext();
  if (ctx) redirect(safeNext(sp.next) ?? homeFor(ctx));

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="bg-rail px-6 py-8 text-rail-ink sm:px-10 lg:flex lg:flex-col lg:justify-between lg:px-14 lg:py-14">
        <div>
          <p className="font-display text-[34px] font-bold leading-none tracking-[0.08em] text-white">OAGI&nbsp;TECH</p>
          <p className="mt-2 text-sm text-rail-muted">Integrated Inspection &amp; Technical Assurance</p>
        </div>
        <div className="mt-8 hidden lg:block">
          <p className="max-w-[16ch] font-display text-[44px] font-semibold leading-[1.05] text-white">
            One asset ID. One controlled record. One clear status.
          </p>
          <ul className="mt-8 flex flex-wrap gap-2" aria-label="Inspection status vocabulary">
            {[
              ["Compliant", "bg-ok-soft text-ok"],
              ["Observation", "bg-watch-soft text-watch"],
              ["Restricted use", "bg-restrict-soft text-restrict"],
              ["Reject", "bg-reject-soft text-reject"],
            ].map(([label, cls]) => (
              <li key={label} className={`inline-flex h-7 items-center gap-1.5 rounded-[4px] px-2.5 text-xs font-semibold ${cls}`}>
                <span aria-hidden className="size-[7px] rounded-full border-[1.5px] border-current" />
                {label}
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-8 hidden text-xs text-rail-muted lg:block">Yanbu, Kingdom of Saudi Arabia · info@oagitech.com</p>
      </section>

      <section className="flex items-start justify-center px-6 py-10 sm:px-10 lg:items-center">
        <div className="w-full max-w-[400px]">
          <h1 className="text-[30px] font-semibold leading-tight text-ink">Sign in</h1>
          <p className="mt-1 text-sm text-ink-2">Use the account issued to you by your administrator.</p>
          {sp.error === "disabled" && (
            <p role="alert" className="mt-4 rounded-panel border border-reject/30 bg-reject-soft px-4 py-3 text-sm text-reject">
              This account is disabled. Contact your administrator.
            </p>
          )}
          <LoginForm next={safeNext(sp.next)} />
        </div>
      </section>
    </div>
  );
}
