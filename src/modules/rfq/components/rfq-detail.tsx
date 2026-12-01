import { Paperclip } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Panel, StatusTag } from "@/components/ui/primitives";
import { fmtDate, fmtDateTime } from "@/lib/format";
import type { RfqDetail } from "../queries";
import { RFQ_STATUS, type RfqStatus } from "../schema";

const kb = (n: string) => { const b = Number(n); return b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`; };

const Item = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><dt className="label">{label}</dt><dd className="mt-0.5 text-sm text-ink">{children || <span className="text-ink-3">—</span>}</dd></div>
);

/** The body of an RFQ: used by the client portal and by Head Office. `staff` reveals internal names. */
export function RfqDetailView({ d, staff }: { d: RfqDetail; staff?: boolean }) {
  const r = d.r;
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-6">
        <Panel title="Request">
          <dl className="grid gap-4 sm:grid-cols-2">
            <Item label="Site / location">{r.site_location}</Item>
            <Item label="Needed by">{r.required_by ? fmtDate(r.required_by) : null}</Item>
            <Item label="Submitted">{fmtDateTime(r.submitted_at)}{r.submitted_by_name ? ` by ${r.submitted_by_name}` : ""}</Item>
            <Item label="Regional team">{r.region_name ? (staff && r.manager_name ? `${r.region_name} · ${r.manager_name}` : r.region_name) : "Not assigned yet"}</Item>
          </dl>
          <div className="mt-5 border-t border-line pt-4">
            <p className="label">Scope of work</p>
            <p className="mt-1 max-w-[70ch] whitespace-pre-line text-sm text-ink">{r.description}</p>
          </div>
        </Panel>

        <Panel title="Services requested" flush>
          <DataTable rows={d.services} rowKey={(s) => s.code} empty={{ title: "No services" }}
            columns={[
              { key: "c", header: "Code", cell: (s) => <span className="code text-ink">{s.code}</span> },
              { key: "n", header: "Service", cell: (s) => <span className="font-medium">{s.name}</span> },
              { key: "k", header: "Category", className: "text-ink-2", cell: (s) => s.category },
            ]} />
        </Panel>

        <Panel title="Attachments" flush>
          {d.attachments.length === 0 ? <p className="px-5 py-6 text-sm text-ink-2">No files were attached.</p> : (
            <ul>
              {d.attachments.map((a) => (
                <li key={a.file_id} className="flex items-center gap-3 border-b border-line px-5 py-3 last:border-0">
                  <Paperclip size={16} aria-hidden className="shrink-0 text-ink-3" />
                  <a href={`/api/files/${a.file_id}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-medium text-steel underline">{a.original_name}</a>
                  <span className="text-[13px] text-ink-3">{kb(a.size_bytes)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Progress">
        <ol className="relative space-y-5">
          {d.events.map((e, i) => {
            const s = RFQ_STATUS[e.to_status as RfqStatus];
            const last = i === d.events.length - 1;
            return (
              <li key={e.id} className="relative pl-7">
                {!last && <span aria-hidden className="absolute left-[7px] top-4 h-[calc(100%+0.75rem)] w-px bg-line-strong" />}
                <span aria-hidden className={`absolute left-0 top-1 size-[15px] rounded-full border-2 ${last ? "border-steel bg-steel" : "border-line-strong bg-surface"}`} />
                <div className="flex flex-wrap items-center gap-2"><StatusTag tone={s.tone}>{s.label}</StatusTag><span className="text-[13px] text-ink-3">{fmtDateTime(e.at)}</span></div>
                <p className="mt-1 text-[13px] text-ink-2">{staff && e.actor ? `${e.actor}. ` : ""}{s.client}</p>
                {e.note && e.to_status !== "submitted" && <p className="mt-1 rounded-control bg-sunken px-3 py-2 text-[13px] text-ink">{e.note}</p>}
              </li>
            );
          })}
        </ol>
      </Panel>
    </div>
  );
}
