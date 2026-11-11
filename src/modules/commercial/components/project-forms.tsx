"use client";

import { ActionForm, FileField, SelectField, SubmitButton, TextField } from "@/components/ui/form";
import { PROJECT_STATUS } from "../schema";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Action = (prev: State, fd: FormData) => Promise<State>;

export function ProjectUpdateForm({ action, status, next, startDate, endDate }: { action: Action; status: string; next: string[]; startDate: string | null; endDate: string | null }) {
  const options = [status, ...next].map((s) => ({ value: s, label: PROJECT_STATUS[s].label + (s === status ? " (current)" : "") }));
  return (
    <ActionForm action={action}>
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label="Status" name="status" required defaultValue={status} options={options} hint="Only valid next steps are offered. The client is notified of each change." />
        <TextField label="Planned start" name="start_date" type="date" defaultValue={startDate} />
        <TextField label="Planned finish" name="end_date" type="date" defaultValue={endDate} />
      </div>
      <SubmitButton pendingLabel="Saving…">Save project</SubmitButton>
    </ActionForm>
  );
}

export function UploadDocForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label="Type" name="kind" required defaultValue="report" options={[{ value: "report", label: "Report" }, { value: "certificate", label: "Certificate" }, { value: "other", label: "Other" }]} />
        <TextField label="Title" name="title" required placeholder="Ultrasonic thickness report" />
        <TextField label="Issued on" name="issued_on" type="date" />
      </div>
      <FileField label="File" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" required hint="PDF or image, up to 25 MB. Not visible to the client until released." />
      <SubmitButton pendingLabel="Uploading…">Upload document</SubmitButton>
    </ActionForm>
  );
}
