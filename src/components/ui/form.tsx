"use client";

import { createContext, useActionState, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Alert, Button, cn } from "./primitives";

type State = {
  ok: boolean; message?: string; errors?: Record<string, string>; values?: Record<string, string>;
  secret?: { label: string; value: string };
} | null;

const FormCtx = createContext<{ state: State }>({ state: null });
const inputBase =
  "w-full rounded-control border border-line-strong bg-surface px-3 text-sm text-ink hover:border-ink-3 " +
  "focus:border-steel focus:outline-2 focus:outline-offset-0 focus:outline-steel/40 disabled:bg-sunken disabled:text-ink-3";

/** Wraps a server action: shows validation errors per field, an overall message, and keeps typed values on error. */
export function ActionForm({ action, children, className, resetOnSuccess, successMessage = true }: {
  action: (prev: State, fd: FormData) => Promise<State>;
  children: ReactNode; className?: string; resetOnSuccess?: boolean; successMessage?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok && resetOnSuccess) ref.current?.reset(); }, [state, resetOnSuccess]);
  return (
    <FormCtx.Provider value={{ state }}>
      <form ref={ref} action={formAction} className={cn("space-y-4", className)} noValidate>
        {state && !state.ok && state.message && <Alert tone="reject">{state.message}</Alert>}
        {state?.ok && state.message && successMessage && <Alert tone="ok">{state.message}</Alert>}
        {state?.secret && <SecretBox label={state.secret.label} value={state.secret.value} />}
        {children}
      </form>
    </FormCtx.Provider>
  );
}

function SecretBox({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-panel border border-watch/40 bg-watch-soft p-4">
      <p className="label text-watch">{label} · shown once</p>
      <p className="code mt-1 break-all text-xl text-ink">{value}</p>
      <p className="mt-1 text-[13px] text-ink-2">Give it to the user securely. They must choose a new password at first sign-in.</p>
      <Button type="button" className="mt-2" onClick={async () => { await navigator.clipboard.writeText(value); setCopied(true); }}>
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

export function useField(name: string, fallback?: string) {
  const { state } = useContext(FormCtx);
  return { error: state?.errors?.[name], value: state?.values?.[name] ?? fallback };
}

function Shell({ label, name, hint, error, required, children }:
  { label: string; name: string; hint?: string; error?: string; required?: boolean; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={name} className="block text-sm font-semibold text-ink">
        {label}{required && <span aria-hidden className="text-reject"> *</span>}
      </label>
      {children}
      {hint && !error && <p className="text-[13px] text-ink-3">{hint}</p>}
      {error && <p role="alert" className="text-[13px] font-medium text-reject">{error}</p>}
    </div>
  );
}

export function TextField({ label, name, defaultValue, hint, required, type = "text", placeholder, autoComplete, disabled }: {
  label: string; name: string; defaultValue?: string | null; hint?: string; required?: boolean;
  type?: string; placeholder?: string; autoComplete?: string; disabled?: boolean;
}) {
  const f = useField(name, defaultValue ?? "");
  return (
    <Shell label={label} name={name} hint={hint} error={f.error} required={required}>
      <input id={name} name={name} type={type} defaultValue={f.value} key={f.value} placeholder={placeholder}
        autoComplete={autoComplete} disabled={disabled} aria-invalid={!!f.error} className={cn(inputBase, "h-10")} />
    </Shell>
  );
}

export function TextAreaField({ label, name, defaultValue, hint, rows = 3 }:
  { label: string; name: string; defaultValue?: string | null; hint?: string; rows?: number }) {
  const f = useField(name, defaultValue ?? "");
  return (
    <Shell label={label} name={name} hint={hint} error={f.error}>
      <textarea id={name} name={name} rows={rows} defaultValue={f.value} key={f.value} aria-invalid={!!f.error}
        className={cn(inputBase, "py-2")} />
    </Shell>
  );
}

export function SelectField({ label, name, options, defaultValue, hint, required, placeholder, disabled, value, onChange }: {
  label: string; name: string; options: { value: string; label: string }[]; defaultValue?: string | null;
  hint?: string; required?: boolean; placeholder?: string; disabled?: boolean;
  /** Controlled mode (used where one select drives another). */
  value?: string; onChange?: (v: string) => void;
}) {
  const f = useField(name, defaultValue ?? "");
  const controlled = value !== undefined;
  return (
    <Shell label={label} name={name} hint={hint} error={f.error} required={required}>
      <select id={name} name={name} disabled={disabled} aria-invalid={!!f.error} className={cn(inputBase, "h-10")}
        key={controlled ? "controlled" : f.value}
        {...(controlled
          ? { value, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onChange?.(e.target.value) }
          // React resets uncontrolled fields after a form action; defaultValue + key restores what was typed. onChange only reports the choice.
          : { defaultValue: f.value, onChange: onChange ? (e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value) : undefined })}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Shell>
  );
}

export function FileField({ label, name, accept, hint, required }:
  { label: string; name: string; accept: string; hint?: string; required?: boolean }) {
  const f = useField(name);
  return (
    <Shell label={label} name={name} hint={hint} error={f.error} required={required}>
      <input id={name} name={name} type="file" accept={accept} aria-invalid={!!f.error}
        className="block w-full text-sm text-ink file:mr-3 file:h-10 file:cursor-pointer file:rounded-control file:border file:border-line-strong file:bg-surface file:px-3.5 file:text-sm file:font-semibold file:text-ink hover:file:bg-sunken" />
    </Shell>
  );
}

export function SubmitButton({ children, pendingLabel = "Saving…", variant = "primary", size, className }:
  { children: ReactNode; pendingLabel?: string; variant?: "primary" | "secondary" | "danger"; size?: "md" | "lg"; className?: string }) {
  const { pending } = useFormStatus();
  return <Button type="submit" variant={variant} size={size} className={className} disabled={pending}>{pending ? pendingLabel : children}</Button>;
}

/** Destructive or irreversible actions always ask first, in a native dialog (focus-trapped, Esc closes). */
export function ConfirmButton({ label, title, message, confirmLabel, action, variant = "danger" }: {
  label: string; title: string; message: string; confirmLabel: string;
  action: (prev: State, fd: FormData) => Promise<State>; variant?: "danger" | "secondary";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, formAction] = useActionState(action, null);
  // A one-time secret (temporary password) keeps the dialog open so the administrator can copy it.
  useEffect(() => { if (state?.ok && !state.secret) ref.current?.close(); }, [state]);
  return (
    <>
      <Button type="button" variant={variant} onClick={() => ref.current?.showModal()}>{label}</Button>
      <dialog ref={ref} className="m-auto w-[min(92vw,26rem)] rounded-panel border border-line bg-surface p-0 text-ink shadow-pop backdrop:bg-ink/50">
        <form action={formAction} className="space-y-4 p-5">
          <h2 className="text-xl font-semibold">{title}</h2>
          <p className="text-sm text-ink-2">{message}</p>
          {state && !state.ok && state.message && <Alert tone="reject">{state.message}</Alert>}
          {state?.ok && state.secret && <SecretBox label={state.secret.label} value={state.secret.value} />}
          <div className="flex justify-end gap-2">
            {state?.ok && state.secret ? (
              <Button type="button" variant="primary" onClick={() => ref.current?.close()}>Done</Button>
            ) : (
              <>
                <Button type="button" onClick={() => ref.current?.close()}>Cancel</Button>
                <SubmitButton variant="danger" pendingLabel="Working…">{confirmLabel}</SubmitButton>
              </>
            )}
          </div>
        </form>
      </dialog>
    </>
  );
}

