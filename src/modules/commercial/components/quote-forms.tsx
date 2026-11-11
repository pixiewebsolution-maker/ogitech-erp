"use client";

import { ActionForm, SubmitButton, TextAreaField, TextField } from "@/components/ui/form";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Action = (prev: State, fd: FormData) => Promise<State>;

export function QuoteMetaForm({ action, validUntil, terms }: { action: Action; validUntil: string | null; terms: string | null }) {
  return (
    <ActionForm action={action}>
      <div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
        <TextField label="Valid until" name="valid_until" type="date" required defaultValue={validUntil} />
        <TextAreaField label="Terms" name="terms" rows={3} defaultValue={terms} hint="Payment terms, exclusions, access and permit assumptions." />
      </div>
      <SubmitButton pendingLabel="Saving…">Save validity and terms</SubmitButton>
    </ActionForm>
  );
}

export function AddLineForm({ action, services }: { action: Action; services: { code: string; name: string }[] }) {
  return (
    <ActionForm action={action} resetOnSuccess successMessage={false}>
      <datalist id="service-codes">{services.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}</datalist>
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <TextField label="Service code" name="service_code" placeholder="NDT-003" hint="The first coded line names the project." />
        <TextField label="Description" name="description" required placeholder="PAUT of 24 butt welds" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Quantity" name="qty" required defaultValue="1" />
        <TextField label="Unit" name="unit" required defaultValue="job" />
        <TextField label="Unit price (SAR, excl. VAT)" name="unit_price" required placeholder="0.00" />
      </div>
      <SubmitButton pendingLabel="Adding…">Add line</SubmitButton>
    </ActionForm>
  );
}

export function PlainAction({ action, label, hint, variant = "primary", pending = "Working…" }: {
  action: Action; label: string; hint?: string; variant?: "primary" | "secondary" | "danger"; pending?: string;
}) {
  return (
    <ActionForm action={action}>
      {hint && <p className="text-sm text-ink-2">{hint}</p>}
      <SubmitButton variant={variant} pendingLabel={pending}>{label}</SubmitButton>
    </ActionForm>
  );
}

export function ReturnForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action}>
      <TextAreaField label="What should the region change?" name="note" rows={3} />
      <SubmitButton variant="secondary" pendingLabel="Returning…">Return for revision</SubmitButton>
    </ActionForm>
  );
}
