"use client";

import { useState, useTransition } from "react";
import { ActionForm, ConfirmButton, SelectField, SubmitButton, TextField } from "@/components/ui/form";
import { Alert, cn } from "@/components/ui/primitives";

type State = Parameters<Parameters<typeof ActionForm>[0]["action"]>[0];
type Action = (prev: State, fd: FormData) => Promise<State>;

export function CreateAccountForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Full name" name="full_name" required autoComplete="off" />
        <TextField label="Email" name="email" type="email" required autoComplete="off" />
        <SelectField label="Role" name="role" required placeholder="Select role" options={[
          { value: "super_admin", label: "Super Admin" },
          { value: "accounts_manager", label: "Accounts Manager" },
          { value: "accounts_officer", label: "Accounts Officer" },
        ]} />
      </div>
      <p className="text-[13px] text-ink-3">For Head Office staff. Regional staff get their sign-in from their employee record.</p>
      <SubmitButton pendingLabel="Creating…">Create account</SubmitButton>
    </ActionForm>
  );
}

export function UserRowActions({ resetAction, activeAction, isActive, name, isSelf }: {
  resetAction: Action; activeAction: Action; isActive: boolean; name: string; isSelf: boolean;
}) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <ConfirmButton variant="secondary" label="Reset password" title="Reset this password?"
        message={`${name} will be signed out everywhere and must choose a new password. You will see the temporary password once on the next screen.`}
        confirmLabel="Reset password" action={resetAction} />
      {!isSelf && (
        <ConfirmButton variant={isActive ? "danger" : "secondary"} label={isActive ? "Disable" : "Enable"}
          title={isActive ? "Disable this account?" : "Enable this account?"}
          message={isActive ? `${name} will be signed out and unable to sign in.` : `${name} will be able to sign in again.`}
          confirmLabel={isActive ? "Disable" : "Enable"} action={activeAction} />
      )}
    </div>
  );
}

/** Permission matrix. Each checkbox saves immediately; failures put the box back and say why. */
export function RoleMatrix({ roles, modules, granted, save, canEdit }: {
  roles: { key: string; name: string }[];
  modules: { module: string; perms: { key: string; description: string }[] }[];
  granted: string[];                                   // "role:perm"
  save: (roleKey: string, permKey: string, granted: boolean) => Promise<{ ok: boolean; message?: string }>;
  canEdit: boolean;
}) {
  const [set, setSet] = useState(() => new Set(granted));
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  function toggle(role: string, perm: string, next: boolean) {
    const id = `${role}:${perm}`;
    setError(null);
    setSet((s) => { const n = new Set(s); if (next) n.add(id); else n.delete(id); return n; });
    start(async () => {
      const r = await save(role, perm, next);
      if (!r.ok) {
        setError(r.message ?? "Could not save.");
        setSet((s) => { const n = new Set(s); if (next) n.delete(id); else n.add(id); return n; });
      }
    });
  }

  return (
    <div>
      {error && <div className="mb-3"><Alert tone="reject">{error}</Alert></div>}
      <div className="overflow-x-auto rounded-panel border border-line bg-surface shadow-panel">
        <table className="w-full min-w-[900px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line bg-sunken">
              <th scope="col" className="label sticky left-0 z-10 bg-sunken px-4 py-2.5 text-left">Permission</th>
              {roles.map((r) => <th key={r.key} scope="col" className="label px-2 py-2.5 text-center align-bottom"><span className="block max-w-[6.5rem]">{r.name}</span></th>)}
            </tr>
          </thead>
          {modules.map((m) => (
            <tbody key={m.module}>
              <tr><th colSpan={roles.length + 1} scope="colgroup" className="bg-ground px-4 pb-1 pt-4 text-left font-display text-base font-semibold capitalize text-ink">{m.module}</th></tr>
              {m.perms.map((p) => (
                <tr key={p.key} className="border-b border-line last:border-0 hover:bg-sunken/60">
                  <th scope="row" className="sticky left-0 bg-surface px-4 py-2 text-left font-normal">
                    <span className="code block text-[13px] text-ink">{p.key}</span>
                    <span className="block text-[13px] text-ink-3">{p.description}</span>
                  </th>
                  {roles.map((r) => {
                    const locked = r.key === "super_admin" || !canEdit;
                    const on = set.has(`${r.key}:${p.key}`);
                    return (
                      <td key={r.key} className={cn("px-2 py-2 text-center", on && "bg-steel-soft/60")}>
                        <input type="checkbox" checked={on} disabled={locked}
                          aria-label={`${r.name}: ${p.key}`} onChange={(e) => toggle(r.key, p.key, e.target.checked)}
                          className="size-4 cursor-pointer accent-[oklch(0.46_0.12_255)] disabled:cursor-not-allowed" />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}

export function NameForm({ action, label, submit, placeholder }: { action: Action; label: string; submit: string; placeholder?: string }) {
  return (
    <ActionForm action={action} resetOnSuccess className="flex flex-wrap items-end gap-3 space-y-0">
      <div className="min-w-[14rem] flex-1"><TextField label={label} name="name" required placeholder={placeholder} autoComplete="off" /></div>
      <div className="pb-0.5"><SubmitButton pendingLabel="Adding…">{submit}</SubmitButton></div>
    </ActionForm>
  );
}

/** Authorised headcount per designation and region. Each cell shows how many seats are filled. */
export function QuotaMatrix({ action, regions, designations, cells, canEdit }: {
  action: Action;
  regions: { id: string; code: string; name: string }[];
  designations: { id: string; name: string }[];
  cells: Record<string, { authorised: number; filled: number }>;     // key: regionId_designationId
  canEdit: boolean;
}) {
  return (
    <ActionForm action={action}>
      <div className="overflow-x-auto rounded-panel border border-line">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line bg-sunken">
              <th scope="col" className="label px-4 py-2.5 text-left">Designation</th>
              {regions.map((r) => <th key={r.id} scope="col" className="label px-3 py-2.5 text-center"><span className="code">{r.code}</span></th>)}
              <th scope="col" className="label px-3 py-2.5 text-center">Total</th>
            </tr>
          </thead>
          <tbody>
            {designations.map((d) => {
              const total = regions.reduce((n, r) => n + (cells[`${r.id}_${d.id}`]?.authorised ?? 0), 0);
              return (
                <tr key={d.id} className="border-b border-line last:border-0">
                  <th scope="row" className="px-4 py-2 text-left font-medium">{d.name}</th>
                  {regions.map((r) => {
                    const c = cells[`${r.id}_${d.id}`];
                    const full = c && c.filled >= c.authorised;
                    return (
                      <td key={r.id} className="px-3 py-2 text-center">
                        <div className="inline-flex items-center gap-2">
                          <input name={`q_${r.id}_${d.id}`} type="number" min={0} max={99} defaultValue={c?.authorised ?? 0} disabled={!canEdit}
                            aria-label={`${d.name}, ${r.code}: authorised`}
                            className="h-9 w-16 rounded-control border border-line-strong bg-surface px-2 text-center text-sm focus:border-steel focus:outline-2 focus:outline-steel/40 disabled:bg-sunken" />
                          <span className={cn("w-9 text-left text-[13px]", full ? "text-ok" : "text-watch")}>{c?.filled ?? 0} in</span>
                        </div>
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 text-center font-semibold">{total}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-line bg-sunken">
              <th scope="row" className="px-4 py-2 text-left font-semibold">All designations</th>
              {regions.map((r) => (
                <td key={r.id} className="px-3 py-2 text-center font-semibold">
                  {designations.reduce((n, d) => n + (cells[`${r.id}_${d.id}`]?.authorised ?? 0), 0)}
                </td>
              ))}
              <td className="px-3 py-2 text-center font-semibold">
                {regions.reduce((n, r) => n + designations.reduce((m, d) => m + (cells[`${r.id}_${d.id}`]?.authorised ?? 0), 0), 0)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      {canEdit && <SubmitButton>Save authorised headcount</SubmitButton>}
    </ActionForm>
  );
}
