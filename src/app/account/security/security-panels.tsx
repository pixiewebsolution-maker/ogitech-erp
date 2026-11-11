"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { authClient } from "@/lib/auth-client";
import { markPasswordChanged } from "@/modules/account/actions";
import { Alert, Button, Field, Input, Panel, StatusTag } from "@/components/ui/primitives";

type Setup = { qr: string; secret: string; backupCodes: string[] };

function TwoFactor({ enabled, mandatory, home }: { enabled: boolean; mandatory: boolean; home: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function begin(e: React.FormEvent) {
    e.preventDefault();
    setPending(true); setError(null);
    const { data, error: err } = await authClient.twoFactor.enable({ password });
    setPending(false);
    if (err || !data) { setError("Password is incorrect."); return; }
    const uri = (data as { totpURI: string }).totpURI;
    const secret = new URL(uri).searchParams.get("secret") ?? "";
    setSetup({ qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }), secret, backupCodes: (data as { backupCodes: string[] }).backupCodes });
    setPassword("");
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setPending(true); setError(null);
    const { error: err } = await authClient.twoFactor.verifyTotp({ code: code.replace(/\s+/g, "") });
    setPending(false);
    if (err) { setError("That code is not valid. Check the time on your phone and try again."); return; }
    router.replace(home);
    router.refresh();
  }

  async function disable(e: React.FormEvent) {
    e.preventDefault();
    setPending(true); setError(null);
    const { error: err } = await authClient.twoFactor.disable({ password });
    setPending(false);
    if (err) { setError(mandatory ? "Two-factor authentication is mandatory for your role." : "Password is incorrect."); return; }
    setPassword("");
    router.refresh();
  }

  if (setup) {
    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-5 sm:flex-row">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="QR code for your authenticator app" width={220} height={220} className="rounded-panel border border-line" />
          <div className="min-w-0 space-y-2 text-sm text-ink-2">
            <p>1. Scan the QR code with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy).</p>
            <p>2. Or enter this key manually:</p>
            <p className="code break-all rounded-control bg-sunken px-3 py-2 text-base text-ink">{setup.secret}</p>
          </div>
        </div>
        <div>
          <p className="label">Backup codes</p>
          <p className="mt-1 text-[13px] text-ink-2">Store these somewhere safe. Each works once if you lose your phone. They are shown only now.</p>
          <ul className="code mt-2 grid grid-cols-2 gap-x-6 gap-y-1 rounded-control bg-sunken px-4 py-3 text-base">
            {setup.backupCodes.map((c) => <li key={c}>{c}</li>)}
          </ul>
          <label className="mt-3 flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="size-4" />
            I have saved my backup codes
          </label>
        </div>
        <form onSubmit={confirm} className="space-y-4" noValidate>
          <Field label="Code from your app" htmlFor="totp" hint="Enter the 6-digit code to finish setup." error={error}>
            <Input id="totp" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />
          </Field>
          <Button type="submit" variant="primary" disabled={pending || !saved || !code.trim()}>
            {pending ? "Verifying…" : "Turn on two-factor authentication"}
          </Button>
        </form>
      </div>
    );
  }

  if (enabled) {
    return (
      <form onSubmit={disable} className="space-y-4" noValidate>
        <p className="text-sm text-ink-2">
          {mandatory
            ? "Two-factor authentication is mandatory for your role and cannot be turned off."
            : "Turning this off makes your account easier to take over."}
        </p>
        {!mandatory && (
          <>
            <Field label="Confirm your password" htmlFor="pw-off" error={error}>
              <Input id="pw-off" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            <Button type="submit" variant="danger" disabled={pending || !password}>Turn off two-factor authentication</Button>
          </>
        )}
      </form>
    );
  }

  return (
    <form onSubmit={begin} className="space-y-4" noValidate>
      <p className="text-sm text-ink-2">
        Adds a 6-digit code from your phone to every sign-in.{mandatory ? " Required for your role." : ""}
      </p>
      <Field label="Confirm your password" htmlFor="pw-on" error={error}>
        <Input id="pw-on" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </Field>
      <Button type="submit" variant="primary" disabled={pending || !password}>Set up two-factor authentication</Button>
    </form>
  );
}

function ChangePassword({ mustChange, home }: { mustChange: boolean; home: string }) {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setOk(false);
    if (next.length < 12) { setError("Use at least 12 characters. A short sentence works well."); return; }
    setPending(true);
    const { error: err } = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true });
    setPending(false);
    if (err) { setError("Current password is incorrect."); return; }
    setCurrent(""); setNext("");
    const cleared = await markPasswordChanged();
    if (mustChange && cleared.ok) { router.replace(home); router.refresh(); return; }
    setOk(true);
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Current password" htmlFor="pw-cur">
        <Input id="pw-cur" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      </Field>
      <Field label="New password" htmlFor="pw-new" hint="At least 12 characters." error={error}>
        <Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
      </Field>
      {ok && <Alert tone="ok">Password changed. Other devices have been signed out.</Alert>}
      <Button type="submit" variant="primary" disabled={pending || !current || !next}>
        {pending ? "Saving…" : "Change password"}
      </Button>
    </form>
  );
}

export function SecurityPanels({ twoFactorEnabled, mandatory, home, mustChange }: { twoFactorEnabled: boolean; mandatory: boolean; home: string; mustChange: boolean }) {
  return (
    <div className="mt-6 space-y-5">
      {!mustChange && (
        <Panel title="Two-factor authentication"
          actions={<StatusTag tone={twoFactorEnabled ? "ok" : mandatory ? "restrict" : "neutral"}>{twoFactorEnabled ? "On" : "Off"}</StatusTag>}>
          <TwoFactor enabled={twoFactorEnabled} mandatory={mandatory} home={home} />
        </Panel>
      )}
      <Panel title={mustChange ? "Choose your new password" : "Password"}><ChangePassword mustChange={mustChange} home={home} /></Panel>
    </div>
  );
}
