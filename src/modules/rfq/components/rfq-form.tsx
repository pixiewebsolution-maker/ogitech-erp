"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField, useField } from "@/components/ui/form";
import { buttonClass, cn } from "@/components/ui/primitives";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Service = { code: string; name: string; category: string; family: string; family_name: string };

const SHOW = 60;

/** Searchable picker over the 563-service catalogue. Selected codes travel as repeated `services` fields. */
function ServicePicker({ services, initialFamily = "", initialQuery = "" }: { services: Service[]; initialFamily?: string; initialQuery?: string }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [q, setQ] = useState(initialQuery);
  const [family, setFamily] = useState(initialFamily);
  const { error } = useField("services");
  const families = useMemo(() => [...new Map(services.map((s) => [s.family, s.family_name])).entries()], [services]);

  const matches = useMemo(() => {
    const term = q.trim().toLowerCase();
    return services.filter((s) => (!family || s.family === family) && (!term || s.code.toLowerCase().includes(term) || s.name.toLowerCase().includes(term) || s.category.toLowerCase().includes(term)));
  }, [services, q, family]);
  const byCode = useMemo(() => new Map(services.map((s) => [s.code, s])), [services]);
  const toggle = (code: string) => setSelected((s) => (s.includes(code) ? s.filter((c) => c !== code) : [...s, code]));

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-semibold text-ink">Services requested <span aria-hidden className="text-reject">*</span></legend>
      {selected.map((c) => <input key={c} type="hidden" name="services" value={c} />)}

      {selected.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Selected services">
          {selected.map((c) => (
            <li key={c} className="flex items-center gap-1.5 rounded-control border border-steel/30 bg-steel-soft py-1 pl-2.5 pr-1 text-sm">
              <span className="code text-steel">{c}</span>
              <span className="max-w-[14rem] truncate text-ink-2">{byCode.get(c)?.name}</span>
              <button type="button" aria-label={`Remove ${c}`} onClick={() => toggle(c)} className="grid size-6 place-items-center rounded-control text-ink-3 hover:bg-surface hover:text-ink"><X size={14} aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by code or name, e.g. UT thickness, CAL-001, hydrostatic"
          aria-label="Search services" className="h-10 min-w-[16rem] flex-1 rounded-control border border-line-strong bg-surface px-3 text-sm focus:border-steel focus:outline-2 focus:outline-steel/40" />
        <select value={family} onChange={(e) => setFamily(e.target.value)} aria-label="Service family"
          className="h-10 w-56 rounded-control border border-line-strong bg-surface px-3 text-sm focus:border-steel focus:outline-2 focus:outline-steel/40">
          <option value="">All service families</option>
          {families.map(([p, n]) => <option key={p} value={p}>{n}</option>)}
        </select>
      </div>

      <ul className="max-h-72 overflow-y-auto rounded-panel border border-line bg-surface" aria-label="Matching services">
        {matches.slice(0, SHOW).map((s) => {
          const on = selected.includes(s.code);
          return (
            <li key={s.code} className="border-b border-line last:border-0">
              <label className={cn("flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-sunken", on && "bg-steel-soft/50")}>
                <input type="checkbox" checked={on} onChange={() => toggle(s.code)} className="mt-1 size-4 accent-[oklch(0.46_0.12_255)]" />
                <span className="code w-[4.5rem] shrink-0 pt-px text-ink-2">{s.code}</span>
                <span className="min-w-0"><span className="block text-sm font-medium text-ink">{s.name}</span><span className="block text-[13px] text-ink-3">{s.category}</span></span>
              </label>
            </li>
          );
        })}
        {matches.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-2">No service matches. Try a different word, or describe what you need in the scope below.</li>}
        {matches.length > SHOW && <li className="px-3 py-2 text-center text-[13px] text-ink-3">Showing {SHOW} of {matches.length}. Type more to narrow the list.</li>}
      </ul>
      {error && <p role="alert" className="text-[13px] font-medium text-reject">{error}</p>}
    </fieldset>
  );
}

export function RfqForm({ action, services, projects, submitLabel = "Submit RFQ", cancelHref = "/client/rfqs", initialFamily, initialQuery }: {
  action: (prev: State, fd: FormData) => Promise<State>; services: Service[]; projects?: { id: string; label: string }[]; submitLabel?: string; cancelHref?: string;
  /** Pre-filter the service picker, e.g. when arriving from a "Book a Service" card. */
  initialFamily?: string; initialQuery?: string;
}) {
  const attach = useField("attachments");
  return (
    <ActionForm action={action} successMessage={false} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><TextField label="Request title" name="title" required placeholder="e.g. Thickness survey of storage tank T-101" autoComplete="off" /></div>
        {projects && <div className="sm:col-span-2"><SelectField label="Related project" name="related_project_id" placeholder="None (a new piece of work)" options={projects.map((p) => ({ value: p.id, label: p.label }))} hint="Optional. Choose a completed or running project if this request follows on from it." /></div>}
        <TextField label="Site / location" name="site_location" required placeholder="e.g. Jubail Industrial Area" autoComplete="off" />
        <TextField label="Needed by" name="required_by" type="date" hint="Optional. The latest date you need the work done." />
      </div>
      <ServicePicker services={services} initialFamily={initialFamily} initialQuery={initialQuery} />
      <TextAreaField label="Scope of work" name="description" rows={5} hint="What needs to be inspected, tested or calibrated: quantities, standards, access and any restrictions." />
      <div className="space-y-1.5">
        <label htmlFor="attachments" className="block text-sm font-semibold text-ink">Attachments</label>
        <input id="attachments" name="attachments" type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp"
          className="block w-full text-sm text-ink file:mr-3 file:h-10 file:cursor-pointer file:rounded-control file:border file:border-line-strong file:bg-surface file:px-3.5 file:text-sm file:font-semibold file:text-ink hover:file:bg-sunken" />
        {attach.error ? <p role="alert" className="text-[13px] font-medium text-reject">{attach.error}</p>
          : <p className="text-[13px] text-ink-3">Drawings, datasheets or photos. Up to 5 files (PDF, JPG, PNG, WebP), 25 MB each.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <SubmitButton pendingLabel="Submitting…">{submitLabel}</SubmitButton>
        <Link href={cancelHref} className={buttonClass("secondary")}>Cancel</Link>
      </div>
    </ActionForm>
  );
}

