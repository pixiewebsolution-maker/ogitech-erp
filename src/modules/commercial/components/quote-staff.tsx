import { ConfirmButton } from "@/components/ui/form";
import { Alert, Panel, StatusTag } from "@/components/ui/primitives";
import { fmtDate } from "@/lib/format";
import type { AuthContext } from "@/lib/session";
import type { QuoteDetail } from "../queries";
import { QUOTE_STATUS } from "../schema";
import { addQuoteLine, removeQuoteLine, returnQuotation, saveQuoteMeta, sendQuotation, submitQuotation, withdrawQuotation } from "../actions";
import { AddLineForm, PlainAction, QuoteMetaForm, ReturnForm } from "./quote-forms";
import { QuoteLines } from "./quote-view";

/**
 * One quotation as staff see it. Region (estimation.manage) edits the draft and submits it; Head Office (quotation.issue)
 * approves and sends it or returns it. What you can do follows from your permission and the quotation's status.
 */
export function QuoteStaff({ d, ctx, services }: { d: QuoteDetail; ctx: AuthContext; services: { code: string; name: string }[] }) {
  const q = d.q; const s = QUOTE_STATUS[q.status];
  const canEstimate = ctx.can("estimation.manage", q.region_id);
  const canIssue = ctx.can("quotation.issue", null);

  return (
    <div className="space-y-6">
      <Panel title={`${q.quote_no}${q.version > 1 ? ` (v${q.version})` : ""}`} description={`${q.client_name} · ${q.rfq_no}`} actions={<StatusTag tone={s.tone}>{s.label}</StatusTag>}>
        <dl className="grid gap-4 sm:grid-cols-4">
          {[["Valid until", q.valid_until ? fmtDate(q.valid_until) : "Not set"], ["Prepared by", q.prepared_by_name ?? "—"], ["Approved by", q.approved_by_name ?? "—"], ["Sent to client", q.sent_at ? fmtDate(q.sent_at) : "—"]].map(([l, v]) => (
            <div key={l}><dt className="label">{l}</dt><dd className="mt-0.5 text-sm">{v}</dd></div>
          ))}
        </dl>
        {q.decision_note && <div className="mt-4"><Alert tone={q.status === "rejected" ? "reject" : "info"} title={q.status === "draft" ? "Returned by Head Office" : "Client note"}>{q.decision_note}</Alert></div>}
        {d.project && <p className="mt-4 text-sm">Project created: <span className="code">{d.project.project_code}</span></p>}
      </Panel>

      <Panel title="Lines and price" flush>
        {d.items.length === 0 ? <p className="px-5 py-6 text-sm text-ink-2">No lines yet.</p> : <QuoteLines items={d.items} q={q} />}
        {q.status === "draft" && canEstimate && d.items.length > 0 && (
          <ul className="border-t border-line px-5 py-3">
            {d.items.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <span className="truncate text-ink-2">{l.line_no}. {l.description}</span>
                <ConfirmButton variant="secondary" label="Remove" title="Remove this line?" message={`“${l.description}” will be removed and the totals recalculated.`} confirmLabel="Remove" action={removeQuoteLine.bind(null, q.id, l.id)} />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {q.status === "draft" && canEstimate && (
        <>
          <Panel title="Add a line"><AddLineForm action={addQuoteLine.bind(null, q.id)} services={services} /></Panel>
          <Panel title="Validity and terms"><QuoteMetaForm action={saveQuoteMeta.bind(null, q.id)} validUntil={q.valid_until} terms={q.terms} /></Panel>
          <Panel title="Send for approval" description="Head Office reviews the price and issues it to the client. The quotation is locked while it is with Head Office.">
            <PlainAction action={submitQuotation.bind(null, q.id)} label="Send to Head Office" pending="Sending…" />
          </Panel>
        </>
      )}
      {q.terms && q.status !== "draft" && <Panel title="Terms"><p className="max-w-[75ch] whitespace-pre-line text-sm">{q.terms}</p></Panel>}

      {q.status === "pending_approval" && canIssue && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Issue to client" description="The client is notified and can accept or reject."><PlainAction action={sendQuotation.bind(null, q.id)} label="Approve and send to client" pending="Sending…" /></Panel>
          <Panel title="Return to the region"><ReturnForm action={returnQuotation.bind(null, q.id)} /></Panel>
        </div>
      )}
      {q.status === "pending_approval" && canEstimate && !canIssue && (
        <Panel title="With Head Office" description="Waiting for approval. You can pull it back to edit."><PlainAction action={withdrawQuotation.bind(null, q.id)} label="Withdraw and edit" variant="secondary" /></Panel>
      )}
    </div>
  );
}
