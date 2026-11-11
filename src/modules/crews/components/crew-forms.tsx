"use client";

import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField, useField } from "@/components/ui/form";
import { PROJECT_ROLES } from "../schema";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Action = (prev: State, fd: FormData) => Promise<State>;

export function CrewForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Crew name" name="name" required placeholder="Crew A, day shift" />
        <TextField label="Notes" name="notes" placeholder="Optional" />
      </div>
      <SubmitButton pendingLabel="Creating…">Create crew</SubmitButton>
    </ActionForm>
  );
}

export type CandidateOption = { id: string; label: string; busy: boolean };

export function MemberForm({ action, candidates, from, to, canOverride }: { action: Action; candidates: CandidateOption[]; from: string; to: string; canOverride: boolean }) {
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Person" name="employee_id" required placeholder="Select a person" options={candidates.map((c) => ({ value: c.id, label: c.label }))}
          hint="Free people are listed first. Anyone already on another crew in these dates is marked." />
        <SelectField label="Role on this project" name="project_role" required placeholder="Select a role" options={PROJECT_ROLES.map((r) => ({ value: r, label: r }))} />
        <TextField label="From" name="from" type="date" required defaultValue={from} />
        <TextField label="To (inclusive)" name="to" type="date" required defaultValue={to} />
      </div>
      <TextField label="Responsibility" name="responsibility" placeholder="Phased array scanning, section A" />
      {canOverride && <TextField label="Double-assignment reason" name="override_reason" hint="Only if this person is already on another crew in these dates. Recorded and audited." />}
      <SubmitButton pendingLabel="Adding…">Add to crew</SubmitButton>
    </ActionForm>
  );
}

export function TaskForm({ action, assignees, lines, templates }: { action: Action; assignees: { id: string; label: string }[]; lines: { value: string; label: string }[]; templates: { value: string; label: string }[] }) {
  if (!assignees.length) return <p className="text-sm text-ink-2">Add people to a crew first. Tasks can only go to crew members.</p>;
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Task" name="title" required placeholder="Thickness survey, shell courses 1 to 4" />
        <SelectField label="Assign to" name="assignee_id" required placeholder="Select a crew member" options={assignees.map((a) => ({ value: a.id, label: a.label }))} />
        <SelectField label="Service line" name="line_no" placeholder="Not tied to a line" options={lines} />
        <TextField label="Due date" name="due_on" type="date" hint="Must fall inside the person's crew dates." />
        <SelectField label="Checklist" name="template_id" placeholder="No checklist" options={templates} hint="The assignee fills it in on their phone and must finish it, with the required photos, before completing the task." />
      </div>
      <TextAreaField label="Instructions" name="instructions" rows={2} />
      <SubmitButton pendingLabel="Assigning…">Assign task</SubmitButton>
    </ActionForm>
  );
}

function NoteField() {
  const f = useField("completion_note");
  return (
    <div className="space-y-1.5">
      <label htmlFor="completion_note" className="block text-sm font-semibold text-ink">Completion note</label>
      <textarea id="completion_note" name="completion_note" rows={3} defaultValue={f.value} key={f.value} aria-invalid={!!f.error}
        className="w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-base text-ink focus:border-steel focus:outline-2 focus:outline-steel/40" placeholder="What was done, anything the supervisor should know" />
      {f.error && <p role="alert" className="text-[13px] font-medium text-reject">{f.error}</p>}
    </div>
  );
}

/** One big thumb-sized step button for the employee; completing asks for a note. */
export function AdvanceForm({ action, label, withNote }: { action: Action; label: string; withNote?: boolean }) {
  return (
    <ActionForm action={action} successMessage={false}>
      {withNote && <NoteField />}
      <SubmitButton pendingLabel="Saving…" size="lg" className="w-full">{label}</SubmitButton>
    </ActionForm>
  );
}
