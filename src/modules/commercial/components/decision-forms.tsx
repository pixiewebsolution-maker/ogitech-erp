"use client";

import { ActionForm, SubmitButton, TextAreaField } from "@/components/ui/form";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Action = (prev: State, fd: FormData) => Promise<State>;

/** The client's accept / reject choice on a quotation. */
export function DecisionPanel({ accept, reject }: { accept: Action; reject: Action }) {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <ActionForm action={accept} successMessage={false}>
        <h3 className="text-[17px] font-semibold text-ink">Accept this quotation</h3>
        <p className="text-sm text-ink-2">A project is created straight away with its project code, and our team schedules the work.</p>
        <TextAreaField label="Purchase order or note (optional)" name="note" rows={2} />
        <SubmitButton pendingLabel="Accepting…">Accept quotation</SubmitButton>
      </ActionForm>
      <ActionForm action={reject} successMessage={false}>
        <h3 className="text-[17px] font-semibold text-ink">Reject this quotation</h3>
        <p className="text-sm text-ink-2">Tell us why so we can help. You can submit a new request at any time.</p>
        <TextAreaField label="Reason" name="note" rows={2} />
        <SubmitButton variant="secondary" pendingLabel="Sending…">Reject quotation</SubmitButton>
      </ActionForm>
    </div>
  );
}
