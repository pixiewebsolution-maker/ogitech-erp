import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export const cn = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(" ");

/* ------------------------------------------------------------------ Buttons */
type Variant = "primary" | "secondary" | "ghost" | "danger";
const base =
  "inline-flex items-center justify-center gap-2 rounded-control font-semibold whitespace-nowrap transition-colors duration-150 " +
  "disabled:cursor-not-allowed disabled:opacity-50 select-none";
const variants: Record<Variant, string> = {
  primary: "bg-amber text-amber-ink hover:bg-amber-strong active:bg-amber-strong",
  secondary: "bg-surface text-ink border border-line-strong hover:bg-sunken",
  ghost: "text-ink-2 hover:bg-sunken hover:text-ink",
  danger: "bg-reject text-white hover:bg-[oklch(0.4_0.17_25)]",
};
const sizes = { md: "h-9 px-3.5 text-sm", lg: "h-12 px-5 text-base" };

export function buttonClass(variant: Variant = "secondary", size: keyof typeof sizes = "md", extra?: string) {
  return cn(base, variants[variant], sizes[size], extra);
}

export function Button({ variant = "secondary", size = "md", className, ...props }:
  ComponentProps<"button"> & { variant?: Variant; size?: keyof typeof sizes }) {
  return <button {...props} className={buttonClass(variant, size, className)} />;
}

export function LinkButton({ variant = "secondary", size = "md", className, ...props }:
  ComponentProps<typeof Link> & { variant?: Variant; size?: keyof typeof sizes }) {
  return <Link {...props} className={buttonClass(variant, size, className)} />;
}

/* ------------------------------------------------------------------ Form fields */
export function Field({ label, hint, error, htmlFor, children }:
  { label: string; hint?: string; error?: string | null; htmlFor: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-semibold text-ink">{label}</label>
      {children}
      {hint && !error && <p className="text-[13px] text-ink-3">{hint}</p>}
      {error && <p role="alert" className="text-[13px] font-medium text-reject">{error}</p>}
    </div>
  );
}

export function Input({ className, large, ...props }: ComponentProps<"input"> & { large?: boolean }) {
  return (
    <input
      {...props}
      className={cn(
        "w-full rounded-control border border-line-strong bg-surface px-3 text-ink",
        "hover:border-ink-3 focus:border-steel focus:outline-2 focus:outline-offset-0 focus:outline-steel/40",
        large ? "h-12 text-base" : "h-10 text-sm",
        className,
      )}
    />
  );
}

/* ------------------------------------------------------------------ Layout pieces */
export function PageHeader({ title, description, actions }:
  { title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[28px] font-semibold leading-tight text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-[65ch] text-sm text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ title, description, actions, children, flush, className }:
  { title?: string; description?: string; actions?: ReactNode; children: ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={cn("rounded-panel border border-line bg-surface shadow-panel", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            {title && <h2 className="text-lg font-semibold leading-tight text-ink">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-ink-3">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      <div className={flush ? "" : "p-5"}>{children}</div>
    </section>
  );
}

export type Stat = { label: string; value: string | number; hint?: string; tone?: Tone };

/** A single ruled strip of figures: one object, not a row of identical cards. */
export function StatStrip({ stats }: { stats: Stat[] }) {
  return (
    <dl className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-panel border border-line bg-line shadow-panel sm:flex">
      {stats.map((s) => (
        <div key={s.label} className="flex-1 bg-surface px-5 py-4 max-sm:[&:last-child:nth-child(odd)]:col-span-2">
          <dt className="label">{s.label}</dt>
          <dd className={cn("mt-1 font-display text-[34px] font-semibold leading-none", s.tone ? toneText[s.tone] : "text-ink")}>
            {s.value}
          </dd>
          {s.hint && <p className="mt-1.5 text-[13px] text-ink-3">{s.hint}</p>}
        </div>
      ))}
    </dl>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-6 py-10 text-center">
      <p className="font-display text-xl font-semibold text-ink">{title}</p>
      {children && <p className="mx-auto mt-1.5 max-w-[52ch] text-sm text-ink-2">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function Alert({ tone = "info", title, children }: { tone?: Tone; title?: string; children: ReactNode }) {
  return (
    <div role={tone === "reject" ? "alert" : "status"} className={cn("rounded-panel border px-4 py-3 text-sm", toneBox[tone])}>
      {title && <p className="font-semibold">{title}</p>}
      <div className={title ? "mt-0.5" : ""}>{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ Status tags (inspection-tag language) */
export type Tone = "ok" | "watch" | "restrict" | "reject" | "info" | "neutral";
export const toneText: Record<Tone, string> = {
  ok: "text-ok", watch: "text-watch", restrict: "text-restrict", reject: "text-reject", info: "text-steel", neutral: "text-ink",
};
const toneBox: Record<Tone, string> = {
  ok: "border-ok/30 bg-ok-soft text-ok",
  watch: "border-watch/30 bg-watch-soft text-watch",
  restrict: "border-restrict/30 bg-restrict-soft text-restrict",
  reject: "border-reject/30 bg-reject-soft text-reject",
  info: "border-steel/25 bg-steel-soft text-steel",
  neutral: "border-line-strong bg-sunken text-ink-2",
};

/** Status is always text plus a punched-hole mark, never colour alone. */
export function StatusTag({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-[4px] border px-2 text-xs font-semibold", toneBox[tone])}>
      <span aria-hidden className="size-[7px] shrink-0 rounded-full border-[1.5px] border-current" />
      {children}
    </span>
  );
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select {...props}
      className={cn("h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-sm text-ink hover:border-ink-3 focus:border-steel focus:outline-2 focus:outline-offset-0 focus:outline-steel/40", className)}>
      {children}
    </select>
  );
}
