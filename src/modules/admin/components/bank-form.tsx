"use client";

import { ActionForm, SubmitButton, TextField } from "@/components/ui/form";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];

export function BankForm({ action, bank }: { action: (prev: State, fd: FormData) => Promise<State>; bank: { bank?: string; account_name?: string; iban?: string } }) {
  return (
    <ActionForm action={action}>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Bank" name="bank" defaultValue={bank.bank} />
        <TextField label="Account name" name="account_name" defaultValue={bank.account_name} />
        <TextField label="IBAN" name="iban" defaultValue={bank.iban} placeholder="SA…" />
      </div>
      <SubmitButton>Save bank details</SubmitButton>
    </ActionForm>
  );
}
