"use client";

import { useState } from "react";
import { ActionForm, ConfirmButton, FileField, SelectField, SubmitButton, TextField } from "@/components/ui/form";
import { Button } from "@/components/ui/primitives";
import { DOCUMENT_TYPES } from "../schema";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Action = (prev: State, fd: FormData) => Promise<State>;

export function AddCertificationForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Certificate" name="cert_type" required placeholder="ISO 9712 UT" />
        <TextField label="Level" name="level" placeholder="Level II" />
        <TextField label="Number" name="cert_number" />
        <TextField label="Issuer" name="issuer" />
        <TextField label="Issued" name="issued_on" type="date" />
        <TextField label="Expires" name="expires_on" type="date" />
      </div>
      <SubmitButton>Add certification</SubmitButton>
    </ActionForm>
  );
}

export function AddSkillForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} resetOnSuccess successMessage={false}>
      <div className="grid items-end gap-4 sm:grid-cols-[1fr_12rem_auto]">
        <TextField label="Technical skill" name="skill" required placeholder="Phased array scanning" />
        <SelectField label="Proficiency" name="proficiency" defaultValue="competent"
          options={["basic", "competent", "advanced", "expert"].map((p) => ({ value: p, label: p[0].toUpperCase() + p.slice(1) }))} />
        <div className="pb-0.5"><SubmitButton>Save skill</SubmitButton></div>
      </div>
    </ActionForm>
  );
}

export function UploadDocumentForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Document type" name="doc_type" required defaultValue="Iqama / ID"
          options={DOCUMENT_TYPES.map((t) => ({ value: t, label: t }))} />
        <TextField label="Title" name="title" required placeholder="Iqama copy" />
        <TextField label="Document number" name="doc_number" />
        <TextField label="Expires" name="expires_on" type="date" />
      </div>
      <FileField label="File" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" required hint="PDF, JPG, PNG or WebP, up to 25 MB." />
      <SubmitButton pendingLabel="Uploading…">Upload document</SubmitButton>
    </ActionForm>
  );
}

export function TransferForm({ action, regions, currentRegionId }: {
  action: Action; currentRegionId: string;
  regions: { id: string; name: string; branches: { id: string; name: string }[] }[];
}) {
  const choices = regions.filter((r) => r.id !== currentRegionId);
  const [region, setRegion] = useState("");
  const branches = choices.find((r) => r.id === region)?.branches ?? [];
  return (
    <ActionForm action={action} successMessage={false}>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Destination region" name="to_region_id" required placeholder="Select region" value={region} onChange={setRegion}
          options={choices.map((r) => ({ value: r.id, label: r.name }))} />
        <SelectField label="Destination city" name="to_branch_id" required placeholder={region ? "Select city" : "Choose a region first"}
          disabled={!region} options={branches.map((b) => ({ value: b.id, label: b.name }))} />
        <TextField label="Effective date" name="effective_date" type="date" required />
        <TextField label="Reason" name="reason" />
      </div>
      <p className="text-[13px] text-ink-3">
        The employee&apos;s sign-in account moves with them. Their reporting manager is cleared, and the destination region must have a free authorised position for their designation.
      </p>
      <SubmitButton variant="danger" pendingLabel="Transferring…">Transfer employee</SubmitButton>
    </ActionForm>
  );
}

export function CreateLoginForm({ action, defaultEmail, roleName }: { action: Action; defaultEmail?: string | null; roleName: string }) {
  return (
    <ActionForm action={action}>
      <TextField label="Sign-in email" name="email" type="email" required defaultValue={defaultEmail}
        hint={`The account is created with the role "${roleName}" in this employee's region.`} />
      <SubmitButton pendingLabel="Creating…">Create sign-in account</SubmitButton>
    </ActionForm>
  );
}

export function ResetPasswordForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action}>
      <SubmitButton variant="secondary" pendingLabel="Resetting…">Reset password</SubmitButton>
    </ActionForm>
  );
}

export { ConfirmButton, Button };
