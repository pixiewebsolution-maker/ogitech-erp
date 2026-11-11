"use client";

import { useState } from "react";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/ui/form";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Action = (prev: State, fd: FormData) => Promise<State>;

export function StartReviewForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action}>
      <p className="text-sm text-ink-2">Mark the request as being reviewed. The client is notified.</p>
      <SubmitButton pendingLabel="Starting…">Start review</SubmitButton>
    </ActionForm>
  );
}

export function AssignForm({ action, regions, managers }: {
  action: Action; regions: { id: string; name: string }[]; managers: { id: string; name: string; region_id: string }[];
}) {
  const [region, setRegion] = useState("");
  const options = managers.filter((m) => m.region_id === region);
  return (
    <ActionForm action={action} successMessage>
      <SelectField label="Region" name="region_id" required placeholder="Select region" value={region} onChange={setRegion}
        options={regions.map((r) => ({ value: r.id, label: r.name }))} />
      <SelectField label="Branch Manager" name="manager_id" required disabled={!region}
        placeholder={region ? (options.length ? "Select manager" : "No Branch Manager in this region") : "Choose a region first"}
        options={options.map((m) => ({ value: m.id, label: m.name }))} />
      <TextField label="Note for the manager" name="note" hint="Optional. Shown in the RFQ history." />
      <SubmitButton pendingLabel="Assigning…">Assign RFQ</SubmitButton>
    </ActionForm>
  );
}

export function DeclineForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action}>
      <TextAreaField label="Reason shown to the client" name="note" rows={3} hint="Be specific so the client knows what to do next." />
      <SubmitButton variant="danger" pendingLabel="Declining…">Decline RFQ</SubmitButton>
    </ActionForm>
  );
}

export function CreateClientForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><TextField label="Company name" name="name" required autoComplete="off" /></div>
        <TextField label="Commercial registration (CR)" name="cr_number" />
        <TextField label="VAT number" name="vat_number" />
        <TextField label="City" name="city" />
        <TextField label="Address" name="address" />
      </div>
      <p className="label pt-2">First contact (gets portal access)</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Contact name" name="contact_name" required autoComplete="off" />
        <TextField label="Job title" name="job_title" />
        <TextField label="Contact email (sign-in)" name="contact_email" type="email" required autoComplete="off" />
        <TextField label="Mobile" name="contact_mobile" type="tel" />
      </div>
      <SubmitButton pendingLabel="Creating…">Create client and sign-in</SubmitButton>
    </ActionForm>
  );
}
