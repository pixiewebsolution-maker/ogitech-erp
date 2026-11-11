import Link from "next/link";
import { buttonClass, StatusTag } from "@/components/ui/primitives";
import { fmtDate, todayRiyadh } from "@/lib/format";
import { advanceTask } from "../actions";
import type { TaskRow } from "../queries";
import { TASK_NEXT, TASK_STATUS } from "../schema";
import { AdvanceForm } from "./crew-forms";

/** Phone-first task cards for the assignee: project code, place, instructions and the one next step. */
export function TaskCards({ tasks }: { tasks: TaskRow[] }) {
  const today = todayRiyadh();
  return (
    <ul className="space-y-4">
      {tasks.map((t) => {
        const next = TASK_NEXT[t.status];
        const late = t.due_on && t.due_on < today && !["completed", "cancelled"].includes(t.status);
        return (
          <li key={t.id} className="rounded-panel border border-line bg-surface p-4 shadow-panel">
            <div className="flex items-start justify-between gap-3">
              <p className="code text-[13px] text-steel">{t.project_code}</p>
              <StatusTag tone={TASK_STATUS[t.status].tone}>{TASK_STATUS[t.status].label}</StatusTag>
            </div>
            <h3 className="mt-1.5 text-lg font-semibold leading-snug text-ink">{t.title}</h3>
            <p className="text-sm text-ink-2">{t.project_title}{t.site_location ? ` · ${t.site_location}` : ""}</p>
            {t.due_on && <p className={late ? "mt-1 text-sm font-semibold text-reject" : "mt-1 text-sm text-ink-2"}>{late ? "Overdue, was due " : "Due "}{fmtDate(t.due_on)}</p>}
            {t.instructions && <p className="mt-3 whitespace-pre-line rounded-control bg-sunken px-3 py-2 text-sm text-ink">{t.instructions}</p>}
            {t.status === "completed" && t.completion_note && <p className="mt-3 text-sm text-ink-2">Your note: {t.completion_note}</p>}
            <div className="mt-4 space-y-2">
              {next && !(next.to === "completed" && t.has_checklist) && <AdvanceForm action={advanceTask.bind(null, t.id, next.to)} label={next.label} withNote={next.to === "completed"} />}
              {t.has_checklist && t.status === "in_progress" && <Link href={`/me/tasks/${t.id}`} className={buttonClass("primary", "lg", "w-full")}>Open checklist and finish</Link>}
              <Link href={`/me/tasks/${t.id}`} className={buttonClass("secondary", "lg", "w-full")}>{t.has_checklist ? "Checklist, photos and report" : "Photos and report"}</Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
