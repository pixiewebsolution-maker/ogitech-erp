"use client";

import { ActionForm, FileField, SubmitButton, TextField } from "@/components/ui/form";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];

/** "I have paid": the client tells Accounts about a transfer, optionally with the bank slip. */
export function PaymentNoticeForm({ action, balance }: { action: (prev: State, fd: FormData) => Promise<State>; balance: string }) {
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Amount paid (SAR)" name="amount" defaultValue={Number(balance).toFixed(2)} required />
        <TextField label="Transfer reference" name="reference" required placeholder="Bank reference number" />
        <TextField label="Date paid" name="paid_on" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
      </div>
      <FileField label="Bank slip (optional)" name="proof" accept="application/pdf,image/jpeg,image/png,image/webp" hint="PDF or image, up to 25 MB." />
      <SubmitButton pendingLabel="Sending…">Notify Accounts of this payment</SubmitButton>
    </ActionForm>
  );
}
