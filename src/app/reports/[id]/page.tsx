import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { releaseReport, reviewReport } from "@/modules/checklists/actions";
import { ReviewForm } from "@/modules/checklists/components/forms";
import { PrintButton } from "@/modules/equipment/components/print-button";
import { getReport } from "@/modules/checklists/queries";
import { PHASE_LABEL, REPORT_STATUS, RESULT_LABEL, RESULT_TONE } from "@/modules/checklists/schema";
import { PlainAction } from "@/modules/commercial/components/quote-forms";
import { Alert, buttonClass, StatusTag } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Service report", robots: { index: false } };
export const dynamic = "force-dynamic";

const Item = ({ label, children }: { label: string; children?: React.ReactNode }) => (
  <div><dt className="label">{label}</dt><dd className="mt-0.5 text-sm text-ink">{children || <span className="text-ink-3">—</span>}</dd></div>
);

/** The report as a document: also the printable (Save as PDF) version. Standalone so a technician, QA/QC, a manager and the client all open the same page. */
export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireContext();
  const r = await getReport(ctx.userId, id);
  if (!r) notFound();
  const d = r.data;
  const isClient = !!ctx.client;
  const canReview = r.status === "submitted" && ctx.can("report.approve", r.region_id);
  const canRelease = r.status === "approved" && ctx.can("project.manage", r.region_id);
  const st = REPORT_STATUS[r.status];
  const back = isClient ? "/client/reports" : r.assignee_user === ctx.userId ? `/me/tasks/${r.task_id}` : `/r/${r.region_code}/reports`;
  const sections = d?.checklist ? [...new Set(d.checklist.items.map((i) => i.section))] : [];

  return (
    <main className="mx-auto max-w-[860px] px-4 py-6 sm:px-6 print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={back} className="text-sm font-medium text-steel underline">Back</Link>
        <PrintButton label="Print or save as PDF" />
      </div>

      <article className="rounded-panel border border-line bg-surface p-6 shadow-panel sm:p-8 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="font-display text-lg font-bold tracking-[0.08em]">OAGI&nbsp;TECH</p>
            <p className="text-[13px] text-ink-3">Integrated Inspection &amp; Technical Assurance</p>
          </div>
          <div className="text-right"><p className="code text-lg">{r.report_no}</p><p className="text-[13px] text-ink-3">Version {r.version}</p><div className="mt-1.5"><StatusTag tone={st.tone}>{st.label}</StatusTag></div></div>
        </header>

        <h1 className="mt-5 text-[26px] font-semibold leading-tight">{r.title}</h1>
        <p className="code mt-1 text-sm text-ink-2">{r.project_code}</p>

        {d && (
          <dl className="mt-5 grid gap-4 sm:grid-cols-2">
            <Item label="Client">{d.project.client}</Item>
            <Item label="Project">{d.project.title}</Item>
            <Item label="Site">{d.project.site}</Item>
            <Item label="Region">{d.project.region}</Item>
            <Item label="Service">{d.task.service}</Item>
            <Item label="Work carried out by">{d.task.assignee}</Item>
            <Item label="Started">{d.task.started_at ? fmtDateTime(d.task.started_at) : null}</Item>
            <Item label="Completed">{d.task.completed_at ? fmtDateTime(d.task.completed_at) : null}</Item>
          </dl>
        )}

        <section className="mt-6"><h2 className="text-lg font-semibold">Summary</h2><p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink">{r.summary ?? "No summary written yet."}</p></section>
        {d?.task.note && <section className="mt-4"><h2 className="text-base font-semibold">Technician’s completion note</h2><p className="mt-1 text-sm text-ink-2">{d.task.note}</p></section>}

        {!d && <div className="mt-6 print:hidden"><Alert tone="info">This report is still a draft. The checklist and photos are attached when it is submitted.</Alert></div>}

        {d?.checklist && (
          <section className="mt-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Checklist: {d.checklist.name} <span className="text-sm font-normal text-ink-3">v{d.checklist.version}</span></h2>
              <p className="text-sm text-ink-2">{d.checklist.passed} passed · {d.checklist.failed} failed</p>
            </div>
            {sections.map((s) => (
              <div key={s} className="mt-4 break-inside-avoid">
                <h3 className="label">{s}</h3>
                <table className="mt-1.5 w-full table-fixed border-collapse text-left text-sm">
                  <thead><tr className="border-b border-line-strong"><th className="w-[46%] py-1.5 pr-3 font-semibold">Check</th><th className="w-[24%] py-1.5 pr-3 font-semibold">Result</th><th className="py-1.5 font-semibold">Remarks</th></tr></thead>
                  <tbody>
                    {d.checklist!.items.filter((i) => i.section === s).map((i, n) => (
                      <tr key={n} className="border-b border-line align-top">
                        <td className="py-2 pr-3">{i.label}</td>
                        <td className="py-2 pr-3">
                          {i.type === "photo" ? <span className="text-ink-2">See photos</span> : i.value === null ? <span className="text-ink-3">Not answered</span> : (
                            <span className="flex flex-wrap items-center gap-2">{i.type !== "pass_fail" && !(i.type === "check" && i.result) && <span>{i.value}{i.unit ? ` ${i.unit}` : ""}</span>}{i.type === "check" && i.result && <span>{i.value === "yes" ? "Yes" : "No"}</span>}{i.result && <StatusTag tone={RESULT_TONE[i.result]}>{RESULT_LABEL[i.result]}</StatusTag>}</span>)}
                        </td>
                        <td className="py-2 text-ink-2">{i.remarks ?? ""}</td>
                      </tr>))}
                  </tbody>
                </table>
              </div>
            ))}
          </section>
        )}

        {d && d.evidence.length > 0 && (
          <section className="mt-8">
            <h2 className="text-lg font-semibold">Photographs</h2>
            <ul className="mt-3 grid grid-cols-2 gap-4 print:grid-cols-2">
              {d.evidence.map((e, n) => (
                <li key={n} className="break-inside-avoid">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/files/${e.file_id}`} alt={e.caption ?? `${PHASE_LABEL[e.phase]} photo`} className="aspect-[4/3] w-full rounded-control border border-line object-cover" />
                  <p className="mt-1 text-[13px] text-ink-2">Figure {n + 1}. {e.caption ?? PHASE_LABEL[e.phase]}{e.item ? ` (${e.item})` : ""}</p>
                  <p className="text-[12px] text-ink-3">{PHASE_LABEL[e.phase]} · {fmtDateTime(e.at)}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {r.reviewed_at && (
          <footer className="mt-8 break-inside-avoid border-t border-line pt-4 text-sm">
            <p className="text-ink-2">{r.status === "approved" ? "Approved" : "Returned"} by <strong className="text-ink">{r.reviewer ?? "QA/QC"}</strong> on {fmtDate(r.reviewed_at)}.{r.review_comment ? ` ${r.review_comment}` : ""}</p>
            {r.submitted_at && <p className="mt-0.5 text-ink-3">Submitted by {r.submitter} on {fmtDate(r.submitted_at)}.</p>}
          </footer>
        )}
      </article>

      {!isClient && (canReview || canRelease || (r.status === "approved" && r.released)) && (
        <section className="mt-6 space-y-4 rounded-panel border border-line bg-surface p-5 shadow-panel print:hidden">
          {canReview && (<><h2 className="text-lg font-semibold">QA/QC review</h2>
            {r.submitter && <p className="text-sm text-ink-2">Submitted by {r.submitter}. A report must be reviewed by someone other than its submitter.</p>}
            <ReviewForm approve={reviewReport.bind(null, r.id, "approved")} reject={reviewReport.bind(null, r.id, "rejected")} /></>)}
          {r.status === "approved" && (
            <div>
              <h2 className="text-lg font-semibold">Client access</h2>
              <p className="mb-3 mt-1 text-sm text-ink-2">{r.released ? `Released to the client${r.released_at ? ` on ${fmtDate(r.released_at)}` : ""}. They can open and print it.` : "Not released. The client cannot see this report yet."}</p>
              {canRelease && <PlainAction action={releaseReport.bind(null, r.id, !r.released)} label={r.released ? "Withdraw from the client" : "Release to the client"} variant={r.released ? "secondary" : "primary"} pending="Saving…" />}
            </div>
          )}
        </section>
      )}
      <p className="mt-6 text-center text-[13px] text-ink-3 print:hidden"><Link href={back} className={buttonClass("ghost")}>Back</Link></p>
    </main>
  );
}
