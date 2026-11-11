"use client";

import { ActionForm, FileField, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/ui/form";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Action = (prev: State, fd: FormData) => Promise<State>;

export function CertForm({ action, requiresCal, requiresInsp }: { action: Action; requiresCal: boolean; requiresInsp: boolean }) {
  const kinds = [...(requiresCal ? [{ value: "calibration", label: "Calibration" }] : []), ...(requiresInsp ? [{ value: "inspection", label: "Inspection" }] : [])];
  if (!kinds.length) return <p className="text-sm text-ink-2">This equipment type does not need calibration or periodic inspection.</p>;
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label="Certificate type" name="kind" required options={kinds} defaultValue={kinds[0].value} />
        <TextField label="Certificate number" name="cert_number" />
        <TextField label="Issued by" name="issuer" placeholder="Laboratory or body" />
        <TextField label="Issued on" name="issued_on" type="date" required />
        <TextField label="Expires on" name="expires_on" type="date" required hint="The next due date is taken from this." />
        <FileField label="Scan of certificate" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" hint="PDF or image. Optional." />
      </div>
      <SubmitButton pendingLabel="Saving…">Record certificate</SubmitButton>
    </ActionForm>
  );
}

export function MaintOpenForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label="Work type" name="kind" required defaultValue="preventive" options={[
          { value: "preventive", label: "Preventive maintenance" }, { value: "repair", label: "Repair" },
          { value: "calibration", label: "Sent for calibration" }, { value: "inspection", label: "Sent for inspection" }]} />
        <TextField label="Vendor or workshop" name="vendor" />
        <div className="sm:col-span-3"><TextField label="What is being done" name="description" required placeholder="Replace probe cable" /></div>
      </div>
      <SubmitButton variant="secondary" pendingLabel="Opening…">Take out of service for this work</SubmitButton>
    </ActionForm>
  );
}

export function MaintCloseForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} className="flex flex-wrap items-end gap-3 space-y-0">
      <div className="w-40"><TextField label="Cost (SAR)" name="cost" placeholder="0.00" /></div>
      <SubmitButton pendingLabel="Closing…">Close work</SubmitButton>
    </ActionForm>
  );
}

export function TransferForm({ action, regions }: { action: Action; regions: { id: string; name: string }[] }) {
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Move to region" name="to_region_id" required placeholder="Select a region" options={regions.map((r) => ({ value: r.id, label: r.name }))} />
        <TextField label="Reason" name="reason" placeholder="Needed for the shutdown job in Jubail" />
      </div>
      <SubmitButton variant="secondary" pendingLabel="Requesting…">Request transfer</SubmitButton>
    </ActionForm>
  );
}

export function ReasonForm({ action, label, field = "note", placeholder }: { action: Action; label: string; field?: string; placeholder?: string }) {
  return (
    <ActionForm action={action} className="flex flex-wrap items-end gap-3 space-y-0">
      <div className="min-w-56 flex-1"><TextAreaField label={label} name={field} rows={2} hint={placeholder} /></div>
      <SubmitButton variant="danger" pendingLabel="Working…">Reject</SubmitButton>
    </ActionForm>
  );
}

export function ReceiveForm({ action, branches }: { action: Action; branches: { id: string; name: string }[] }) {
  return (
    <ActionForm action={action} className="flex flex-wrap items-end gap-3 space-y-0">
      <div className="w-56"><SelectField label="Receiving city" name="branch_id" required placeholder="Select a city" options={branches.map((b) => ({ value: b.id, label: b.name }))} /></div>
      <SubmitButton pendingLabel="Receiving…">Confirm receipt</SubmitButton>
    </ActionForm>
  );
}

export function AllocateForm({ action, assets }: { action: Action; assets: { id: string; label: string }[] }) {
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="sm:col-span-2"><SelectField label="Equipment" name="asset_id" required placeholder="Select available equipment" options={assets.map((a) => ({ value: a.id, label: a.label }))}
          hint="Available items from this region whose calibration and inspection are in date. The dates you choose must also fall inside each certificate’s validity." /></div>
        <TextField label="From" name="from" type="date" required />
        <TextField label="To (inclusive)" name="to" type="date" required />
        <div className="sm:col-span-4"><TextField label="Note" name="note" placeholder="Needed for the weld inspection crew" /></div>
      </div>
      <SubmitButton pendingLabel="Allocating…">Allocate to this project</SubmitButton>
    </ActionForm>
  );
}
