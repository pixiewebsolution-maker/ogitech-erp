import Link from "next/link";
import { ArrowRight, Download } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/primitives";
import { fmtBytes, fmtDate } from "@/lib/format";

/** White rounded card with an icon + bold title and an optional "View All" link, as in the supplied design. */
export function Card({ icon, title, href, linkLabel = "View All", children, className, flush }: {
  icon: ReactNode; title: string; href?: string; linkLabel?: string; children: ReactNode; className?: string; flush?: boolean;
}) {
  return (
    <section className={cn("rounded-2xl border border-line bg-surface shadow-panel", className)}>
      <header className="flex items-center justify-between gap-2 px-6 pb-3 pt-5 sm:gap-3">
        <h2 className="flex items-center gap-2 text-[19px] font-semibold text-ink sm:gap-3"><span aria-hidden className="text-ink">{icon}</span>{title}</h2>
        {href && <Link href={href} className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[15px] font-medium text-steel hover:underline">{linkLabel} <ArrowRight size={16} aria-hidden /></Link>}
      </header>
      <div className={flush ? "" : "px-6 pb-6"}>{children}</div>
    </section>
  );
}

const PILL: Record<string, string> = {
  blue: "bg-[#dde8fb] text-[#2456c8]", green: "bg-[#e4f5ed] text-[#1d7a4c]", amber: "bg-[#fdeed8] text-[#a5600a]",
  gray: "bg-[#eceff4] text-[#46546c]", red: "bg-[#fde8e6] text-[#b3261e]", orange: "bg-[#fde9dc] text-[#b4540c]",
};
export type PillTone = keyof typeof PILL;

export function Pill({ tone, children, className }: { tone: PillTone; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex h-7 items-center whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold", PILL[tone], className)}>{children}</span>;
}

export const toneToPill = (t: string): PillTone => (t === "ok" ? "green" : t === "watch" ? "amber" : t === "reject" ? "red" : t === "restrict" ? "orange" : t === "info" ? "blue" : "gray");

export function Tile({ icon, tint, children }: { icon: ReactNode; tint: string; children: ReactNode }) {
  return <span className={cn("grid size-12 shrink-0 place-items-center rounded-xl", tint)}><span aria-hidden>{icon}</span>{children}</span>;
}

export function Kpi({ href, icon, tint, value, label }: { href: string; icon: ReactNode; tint: string; value: ReactNode; label: string }) {
  return (
    <Link href={href} className="flex min-h-[92px] items-center gap-3.5 rounded-2xl border border-line bg-surface px-4 py-4 shadow-panel transition-shadow hover:shadow-pop">
      <span className={cn("grid size-12 shrink-0 place-items-center rounded-xl", tint)}><span aria-hidden>{icon}</span></span>
      <span className="min-w-0 leading-tight">
        <span className="block whitespace-nowrap text-[24px] font-bold text-ink">{value}</span>
        <span className="mt-0.5 block whitespace-nowrap text-[14.5px] text-ink-2">{label}</span>
      </span>
    </Link>
  );
}

export function FileBadge({ mime, name }: { mime: string; name: string }) {
  const ext = name.split(".").pop()?.toLowerCase();
  const pdf = mime === "application/pdf" || ext === "pdf";
  const sheet = ext === "xls" || ext === "xlsx" || ext === "csv";
  return (
    <span aria-hidden className={cn("grid size-11 shrink-0 place-items-center rounded-lg text-[11px] font-bold",
      pdf ? "bg-[#fde8e6] text-[#d3382c]" : sheet ? "bg-[#e1f4e8] text-[#1d8a4f]" : "bg-[#e4ecfc] text-[#2b5cc9]")}>
      {pdf ? "PDF" : sheet ? "XLS" : "IMG"}
    </span>
  );
}

export function DocRowItem({ doc }: { doc: { file_id: string; title?: string; original_name: string; size_bytes: string; mime: string; date: Date | string | null; sub?: string } }) {
  return (
    <li className="flex items-center gap-3.5 border-t border-line px-6 py-3.5 first:border-t-0">
      <FileBadge mime={doc.mime} name={doc.original_name} />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block break-words text-[15px] font-semibold text-ink sm:truncate">{doc.title ?? doc.original_name}</span>
        <span className="mt-0.5 block text-[13px] text-ink-3">{fmtBytes(doc.size_bytes)} · {fmtDate(doc.date)}{doc.sub ? ` · ${doc.sub}` : ""}</span>
      </span>
      <a href={`/api/files/${doc.file_id}`} download aria-label={`Download ${doc.title ?? doc.original_name}`} className="grid size-10 shrink-0 place-items-center rounded-xl text-ink-2 hover:bg-sunken hover:text-ink"><Download size={20} aria-hidden /></a>
    </li>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-9 text-center">
      <p className="text-[17px] font-semibold text-ink">{title}</p>
      {children && <p className="mx-auto mt-1.5 max-w-[46ch] text-sm text-ink-2">{children}</p>}
    </div>
  );
}

/** Page title block used by the client sub-pages. */
export function ClientHeading({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[30px] font-bold leading-tight text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-[62ch] text-[15px] text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Table in the client portal's style: soft header band, roomy rows. */
export function ClientTable<T>({ columns, rows, rowKey, empty }: {
  columns: { key: string; header: string; cell: (r: T) => ReactNode; align?: "right"; className?: string }[];
  rows: T[]; rowKey: (r: T) => string; empty: { title: string; message?: string };
}) {
  if (!rows.length) return <Empty title={empty.title}>{empty.message}</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[620px] text-left text-[14.5px]">
        <thead>
          <tr className="bg-sunken text-ink-2">
            {columns.map((c) => <th key={c.key} scope="col" className={cn("whitespace-nowrap px-6 py-3 text-sm font-medium", c.align === "right" && "text-right")}>{c.header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} className="border-t border-line hover:bg-sunken/50">
              {columns.map((c) => <td key={c.key} className={cn("px-6 py-4 align-middle", c.align === "right" && "text-right", c.className)}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Row of filter chips (links) used above lists. */
export function Chips({ items, current, base }: { items: { value: string; label: string }[]; current: string; base: string }) {
  return (
    <nav aria-label="Filter" className="mb-5 flex flex-wrap gap-2">
      {items.map((i) => (
        <Link key={i.value} href={i.value ? `${base}?status=${i.value}` : base} aria-current={current === i.value ? "true" : undefined}
          className={cn("inline-flex h-10 items-center rounded-xl border px-4 text-sm font-semibold",
            current === i.value ? "border-[#0b2c53] bg-[#0b2c53] text-white" : "border-line-strong bg-surface text-ink-2 hover:bg-sunken")}>{i.label}</Link>
      ))}
    </nav>
  );
}

export const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div><dt className="text-[13px] font-medium text-ink-3">{label}</dt><dd className="mt-1 text-[15px] font-medium text-ink">{children || <span className="text-ink-3">—</span>}</dd></div>
);
