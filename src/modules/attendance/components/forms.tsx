"use client";

import { ActionForm, SubmitButton, TextField } from "@/components/ui/form";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Action = (prev: State, fd: FormData) => Promise<State>;

export function RecordAttendanceForm({ action, checkIn, checkOut }: { action: Action; checkIn?: string; checkOut?: string }) {
  return (
    <ActionForm action={action} className="flex flex-wrap items-end gap-2 space-y-0" successMessage={false}>
      <div className="w-28"><TextField label="In" name="check_in" type="time" defaultValue={checkIn} /></div>
      <div className="w-28"><TextField label="Out" name="check_out" type="time" defaultValue={checkOut} /></div>
      <div className="pb-0.5"><SubmitButton variant="secondary" pendingLabel="…">Save</SubmitButton></div>
    </ActionForm>
  );
}

/** Large, thumb-friendly button for the mobile portal. */
export function SelfAttendanceButton({ action, label }: { action: Action; label: string }) {
  return (
    <ActionForm action={action}>
      <SubmitButtonLarge label={label} />
    </ActionForm>
  );
}

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/primitives";
function SubmitButtonLarge({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>{pending ? "Please wait…" : label}</Button>;
}
