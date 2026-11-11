"use client";

import { ActionForm, SubmitButton, useField } from "@/components/ui/form";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];

function Inner({ cal, insp, interval }: { cal: boolean; insp: boolean; interval: number }) {
  const f = useField("interval_days", String(interval));
  const box = "size-4 accent-[var(--color-steel)]";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="requires_calibration" defaultChecked={cal} className={box} /> Calibration</label>
      <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="requires_inspection" defaultChecked={insp} className={box} /> Inspection</label>
      <label className="flex items-center gap-1.5 text-sm">Every
        <input name="interval_days" inputMode="numeric" defaultValue={f.value} aria-label="Interval in days" aria-invalid={!!f.error}
          className="h-8 w-16 rounded-control border border-line-strong bg-surface px-2 text-sm" /> days</label>
      <SubmitButton pendingLabel="Saving…" variant="secondary">Save</SubmitButton>
      {f.error && <span role="alert" className="text-[13px] text-reject">{f.error}</span>}
    </div>
  );
}

export function TypeForm({ action, cal, insp, interval }: { action: (prev: State, fd: FormData) => Promise<State>; cal: boolean; insp: boolean; interval: number }) {
  return <ActionForm action={action} className="space-y-0"><Inner cal={cal} insp={insp} interval={interval} /></ActionForm>;
}
