"use client";

import { useState } from "react";
import { Button } from "@/components/ui/primitives";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField, useField } from "@/components/ui/form";
import { ITEM_TYPES, PHASES, type SnapshotItem } from "../schema";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Action = (prev: State, fd: FormData) => Promise<State>;

export function TemplateForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action}>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Checklist name" name="name" required placeholder="UT thickness inspection" />
        <TextField label="Description" name="description" placeholder="When this checklist is used" />
      </div>
      <SubmitButton pendingLabel="Creating…">Create checklist</SubmitButton>
    </ActionForm>
  );
}

/** Fields shown depend on the item type: limits for a measurement, options for a list. */
export function ItemForm({ action, sections }: { action: Action; sections: string[] }) {
  const [type, setType] = useState("check");
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Section" name="section" required defaultValue={sections.at(-1) ?? "General"} hint="Items with the same section are grouped together." />
        <SelectField label="Type" name="type" required defaultValue="check" onChange={setType} options={ITEM_TYPES.map((t) => ({ value: t.value, label: t.label }))} />
      </div>
      <TextField label="Question or check" name="label" required placeholder="Wall thickness at point 1" />
      {type === "measurement" && (
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Unit" name="unit" placeholder="mm" />
          <TextField label="Minimum allowed" name="min_value" placeholder="6.0" hint="A reading below this fails." />
          <TextField label="Maximum allowed" name="max_value" placeholder="12.0" hint="A reading above this fails." />
        </div>
      )}
      {type === "select" && <TextAreaField label="Options" name="options" rows={3} hint="One option per line, at least two." />}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="required" defaultChecked className="size-4 accent-[var(--color-steel)]" />
        {type === "photo" ? "A photo is required before the task can be completed" : "Must be answered before the task can be completed"}</label>
      <SubmitButton pendingLabel="Adding…">Add item</SubmitButton>
    </ActionForm>
  );
}

const big = "h-12 w-full rounded-control border border-line-strong bg-surface px-3 text-base text-ink focus:border-steel focus:outline-2 focus:outline-steel/40";

/** One checklist answer, phone-sized. The database decides pass or fail from the answer and the item's limits. */
export function AnswerForm({ action, item, current, remarks }: { action: Action; item: SnapshotItem; current: string | null; remarks: string | null }) {
  return (
    <ActionForm action={action} successMessage={false} className="space-y-3">
      <AnswerField item={item} current={current} />
      <RemarksWithDefault remarks={remarks} />
      <SubmitButton size="lg" className="w-full" pendingLabel="Saving…" variant={current ? "secondary" : "primary"}>{current ? "Update answer" : "Save answer"}</SubmitButton>
    </ActionForm>
  );
}

function RemarksWithDefault({ remarks }: { remarks: string | null }) {
  const f = useField("remarks", remarks ?? "");
  return (
    <div className="space-y-1.5">
      <label htmlFor="remarks" className="block text-sm font-semibold text-ink">Remarks</label>
      <input id="remarks" name="remarks" defaultValue={f.value} key={f.value} className={big} placeholder="Required if the answer is a fail" />
    </div>
  );
}

function AnswerField({ item, current }: { item: SnapshotItem; current: string | null }) {
  const f = useField("value", current ?? "");
  const err = f.error;
  const common = { id: "value", name: "value", "aria-invalid": !!err, className: big, key: f.value } as const;
  let input: React.ReactNode;
  if (item.type === "check") input = <select {...common} defaultValue={f.value}><option value="">Choose</option><option value="yes">Yes, done</option><option value="no">No</option></select>;
  else if (item.type === "pass_fail") input = <select {...common} defaultValue={f.value}><option value="">Choose</option><option value="pass">Pass</option><option value="fail">Fail</option><option value="na">Not applicable</option></select>;
  else if (item.type === "select") input = <select {...common} defaultValue={f.value}><option value="">Choose</option>{(item.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}</select>;
  else if (item.type === "measurement") input = <input {...common} inputMode="decimal" defaultValue={f.value} placeholder={item.unit ? `Reading in ${item.unit}` : "Reading"} />;
  else input = <textarea {...common} rows={3} defaultValue={f.value} className="w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-base text-ink focus:border-steel focus:outline-2 focus:outline-steel/40" />;
  return (
    <div className="space-y-1.5">
      <label htmlFor="value" className="sr-only">Answer</label>
      {input}
      {item.type === "measurement" && (item.min !== null || item.max !== null) && (
        <p className="text-[13px] text-ink-3">Allowed: {item.min ?? "any"} to {item.max ?? "any"}{item.unit ? ` ${item.unit}` : ""}</p>)}
      {err && <p role="alert" className="text-[13px] font-medium text-reject">{err}</p>}
    </div>
  );
}

/** Photos for a checklist item (preset) or general evidence for the task. Opens the camera on a phone. */
export function EvidenceForm({ action, items, preset }: { action: Action; items?: { value: string; label: string }[]; preset?: boolean }) {
  const f = useField("files");
  return (
    <ActionForm action={action} resetOnSuccess className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor="files" className="block text-sm font-semibold text-ink">{preset ? "Take or choose photos" : "Add photos"}</label>
        <input id="files" name="files" type="file" accept="image/jpeg,image/png,image/webp" multiple aria-invalid={!!f.error}
          className="block w-full text-base text-ink file:mr-3 file:h-12 file:cursor-pointer file:rounded-control file:border file:border-line-strong file:bg-surface file:px-4 file:text-base file:font-semibold file:text-ink hover:file:bg-sunken" />
        {f.error && <p role="alert" className="text-[13px] font-medium text-reject">{f.error}</p>}
      </div>
      {!preset && (
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="When was it taken" name="phase" defaultValue="during" options={PHASES.map((p) => ({ value: p.value, label: p.label }))} />
          {items && items.length > 0 && <SelectField label="Belongs to checklist item" name="item_id" placeholder="Not tied to an item" options={items} />}
        </div>
      )}
      {preset && <input type="hidden" name="phase" value="during" />}
      <TextField label="Caption" name="caption" placeholder={preset ? "Optional" : "What the photo shows"} />
      <SubmitButton size="lg" className="w-full" pendingLabel="Uploading…" variant={preset ? "primary" : "secondary"}>Upload</SubmitButton>
    </ActionForm>
  );
}

export function ReportEditForm({ action, title, summary, resubmit }: { action: Action; title: string; summary: string | null; resubmit?: boolean }) {
  return (
    <ActionForm action={action} className="space-y-4">
      <TextField label="Report title" name="title" required defaultValue={title} />
      <TextAreaField label="Summary of the work" name="summary" rows={5} defaultValue={summary} hint="What was inspected, what was found and what the client should know. The checklist and photos are attached automatically." />
      <p className="text-sm text-ink-2">Submitting freezes what you recorded and sends it to QA/QC.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="intent" value="save" variant="secondary">Save draft</Button>
        <Button type="submit" name="intent" value="submit" variant="primary">{resubmit ? "Resubmit to QA/QC" : "Submit to QA/QC"}</Button>
      </div>
    </ActionForm>
  );
}

export function ReviewForm({ approve, reject }: { approve: Action; reject: Action }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <ActionForm action={approve} className="space-y-3">
        <TextField label="Comment (optional)" name="review_comment" />
        <SubmitButton pendingLabel="Approving…">Approve report</SubmitButton>
      </ActionForm>
      <ActionForm action={reject} className="space-y-3">
        <TextAreaField label="What must be corrected" name="review_comment" rows={2} />
        <SubmitButton variant="danger" pendingLabel="Returning…">Return for correction</SubmitButton>
      </ActionForm>
    </div>
  );
}
