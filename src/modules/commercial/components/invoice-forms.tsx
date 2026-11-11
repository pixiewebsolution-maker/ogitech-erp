"use client";

import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/ui/form";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Action = (prev: State, fd: FormData) => Promise<State>;
const plus30 = () => new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);

export function InvoiceLineForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} resetOnSuccess successMessage={false}>
      <TextField label="Description" name="description" required placeholder="Additional site mobilisation" />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Quantity" name="qty" required defaultValue="1" />
        <TextField label="Unit" name="unit" required defaultValue="job" />
        <TextField label="Unit price (SAR, excl. VAT)" name="unit_price" required placeholder="0.00" />
      </div>
      <SubmitButton pendingLabel="Adding…">Add line</SubmitButton>
    </ActionForm>
  );
}

export function IssueForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action}>
      <div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
        <TextField label="Due date" name="due_date" type="date" required defaultValue={plus30()} />
        <TextAreaField label="Notes for the client" name="notes" rows={2} />
      </div>
      <SubmitButton pendingLabel="Issuing…">Issue invoice to the client</SubmitButton>
    </ActionForm>
  );
}

export function PaymentForm({ action, balance }: { action: Action; balance: string }) {
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-4">
        <TextField label="Amount (SAR)" name="amount" required defaultValue={Number(balance).toFixed(2)} />
        <SelectField label="Method" name="method" required defaultValue="bank_transfer" options={[{ value: "bank_transfer", label: "Bank transfer" }, { value: "cheque", label: "Cheque" }, { value: "cash", label: "Cash" }, { value: "other", label: "Other" }]} />
        <TextField label="Reference" name="reference" />
        <TextField label="Received on" name="received_on" type="date" required defaultValue={today()} />
      </div>
      <SubmitButton pendingLabel="Recording…">Record payment and issue receipt</SubmitButton>
    </ActionForm>
  );
}

export function RejectNoticeForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} className="flex flex-wrap items-end gap-2 space-y-0" successMessage={false}>
      <div className="min-w-[12rem] flex-1"><TextField label="Reason (if rejecting)" name="note" /></div>
      <div className="pb-0.5"><SubmitButton variant="secondary" pendingLabel="…">Reject</SubmitButton></div>
    </ActionForm>
  );
}
