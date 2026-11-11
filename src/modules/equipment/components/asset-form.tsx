"use client";

import { useState } from "react";
import { ActionForm, FileField, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/ui/form";
import { CONDITIONS } from "../schema";
import type { FormOptions } from "../queries";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Action = (prev: State, fd: FormData) => Promise<State>;

export type AssetDefaults = Partial<Record<"type_id" | "branch_id" | "name" | "manufacturer" | "model" | "serial_no" | "purchase_date" | "supplier" | "purchase_cost" | "custodian_employee_id" | "condition" | "quantity" | "notes", string | null>>;

/** One form for registering and editing. The type is fixed after registration because the equipment ID is built from its category. */
export function AssetForm({ action, options, defaults, editing }: { action: Action; options: FormOptions; defaults?: AssetDefaults; editing?: boolean }) {
  const [typeId, setTypeId] = useState(defaults?.type_id ?? "");
  const type = options.types.find((t) => t.id === typeId);
  const typeOptions = options.types.map((t) => ({ value: t.id, label: `${t.category_name} — ${t.name}` }));
  return (
    <ActionForm action={action}>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Equipment type" name="type_id" required placeholder="Select a type" options={typeOptions} defaultValue={defaults?.type_id} onChange={setTypeId} disabled={editing}
          hint={editing ? "The type cannot change after registration." : type ? [type.requires_calibration && "Needs calibration", type.requires_inspection && "Needs periodic inspection", type.tracking_mode === "quantity" && "Tracked by quantity"].filter(Boolean).join(" · ") || "No calibration or inspection required." : "Choose from the company catalogue."} />
        {editing && <input type="hidden" name="type_id" value={typeId} />}
        <SelectField label="City / branch" name="branch_id" required placeholder="Select a city" defaultValue={defaults?.branch_id} options={options.branches.map((b) => ({ value: b.id, label: b.name }))} />
        <TextField label="Name or description" name="name" required defaultValue={defaults?.name} placeholder="Ultrasonic flaw detector" />
        <TextField label="Serial number" name="serial_no" defaultValue={defaults?.serial_no} />
        <TextField label="Manufacturer" name="manufacturer" defaultValue={defaults?.manufacturer} />
        <TextField label="Model" name="model" defaultValue={defaults?.model} />
        <TextField label="Purchase date" name="purchase_date" type="date" defaultValue={defaults?.purchase_date} />
        <TextField label="Supplier" name="supplier" defaultValue={defaults?.supplier} />
        <TextField label="Purchase cost (SAR)" name="purchase_cost" defaultValue={defaults?.purchase_cost} placeholder="12500.00" />
        <SelectField label="Condition" name="condition" required defaultValue={defaults?.condition ?? "good"} options={CONDITIONS.map((c) => ({ value: c, label: c[0].toUpperCase() + c.slice(1) }))} />
        <SelectField label="Custodian" name="custodian_employee_id" placeholder="Not assigned" defaultValue={defaults?.custodian_employee_id} options={options.employees.map((e) => ({ value: e.id, label: e.name }))} hint="The employee responsible for this item. Same region only." />
        {type?.tracking_mode === "quantity" || (editing && Number(defaults?.quantity) > 1)
          ? <TextField label="Quantity" name="quantity" defaultValue={defaults?.quantity ?? "1"} hint="For consumable or bulk items such as PPE sets." />
          : <input type="hidden" name="quantity" value="1" />}
      </div>
      <TextAreaField label="Notes" name="notes" defaultValue={defaults?.notes} rows={3} />
      <FileField label={editing ? "Replace photo" : "Photo"} name="photo" accept="image/jpeg,image/png,image/webp" hint="Optional. JPG, PNG or WebP, up to 25 MB." />
      <SubmitButton pendingLabel="Saving…">{editing ? "Save changes" : "Register equipment"}</SubmitButton>
    </ActionForm>
  );
}
