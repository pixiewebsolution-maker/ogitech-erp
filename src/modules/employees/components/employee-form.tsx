"use client";

import { useState } from "react";
import Link from "next/link";
import { ActionForm, FileField, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import type { FormOptions } from "../queries";
import { EMPLOYEE_STATUSES, STATUS_LABEL } from "../schema";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Initial = {
  full_name?: string; designation_id?: string; department_id?: string; branch_id?: string; email?: string | null; mobile?: string | null;
  joining_date?: string | null; status?: string; reporting_manager_id?: string | null; qualifications?: string | null;
};

export function EmployeeForm({ action, options, initial, cancelHref, submitLabel }: {
  action: (prev: State, fd: FormData) => Promise<State>;
  options: FormOptions; initial?: Initial; cancelHref: string; submitLabel: string;
}) {
  const [designation, setDesignation] = useState(initial?.designation_id ?? "");
  const [department, setDepartment] = useState(initial?.department_id ?? "");

  return (
    <ActionForm action={action} successMessage={false}>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Full name" name="full_name" required defaultValue={initial?.full_name} autoComplete="off" />
        <SelectField label="Status" name="status" required defaultValue={initial?.status ?? "active"}
          options={EMPLOYEE_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
        <SelectField label="Designation" name="designation_id" required placeholder="Select designation"
          hint="Sets the default department and sign-in role."
          value={designation}
          onChange={(v) => {
            setDesignation(v);
            const d = options.designations.find((x) => x.id === v);
            if (d) setDepartment(d.department_id);
          }}
          options={options.designations.map((d) => ({ value: d.id, label: d.name }))} />
        <SelectField label="Department" name="department_id" required placeholder="Select department"
          value={department} onChange={setDepartment}
          options={options.departments.map((d) => ({ value: d.id, label: d.name }))} />
        <SelectField label="Branch / city" name="branch_id" required placeholder="Select city" defaultValue={initial?.branch_id}
          options={options.branches.map((b) => ({ value: b.id, label: b.name }))} />
        <SelectField label="Reporting manager" name="reporting_manager_id" placeholder="None" defaultValue={initial?.reporting_manager_id}
          options={options.managers.map((m) => ({ value: m.id, label: m.name }))} />
        <TextField label="Email" name="email" type="email" defaultValue={initial?.email} autoComplete="off" />
        <TextField label="Mobile" name="mobile" type="tel" defaultValue={initial?.mobile} placeholder="+966 5x xxx xxxx" autoComplete="off" />
        <TextField label="Joining date" name="joining_date" type="date" defaultValue={initial?.joining_date} />
        <FileField label="Profile photograph" name="photo" accept="image/jpeg,image/png,image/webp" hint="JPG, PNG or WebP, up to 25 MB." />
      </div>
      <TextAreaField label="Qualifications" name="qualifications" defaultValue={initial?.qualifications}
        hint="Degrees, diplomas and trade qualifications." rows={3} />
      <div className="flex flex-wrap items-center gap-3 pt-2">
        <SubmitButton>{submitLabel}</SubmitButton>
        <Link href={cancelHref} className={buttonClass("secondary")}>Cancel</Link>
      </div>
    </ActionForm>
  );
}
