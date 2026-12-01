"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Button, Field, Input } from "@/components/ui/primitives";

type Step = "credentials" | "totp" | "backup";

/** A bare username ("admin", "regional1") signs in as <username>@LOGIN_DOMAIN. Keep in sync with db/seed/demo-accounts.ts. */
const LOGIN_DOMAIN = "oagitech.local";
const toEmail = (v: string) => { const s = v.trim().toLowerCase(); return s.includes("@") ? s : `${s}@${LOGIN_DOMAIN}`; };

export function LoginForm({ next }: { next: string | null }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function done() {
    router.replace(next ?? "/");
    router.refresh();
  }

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const { data, error: err } = await authClient.signIn.email({ email: toEmail(email), password });
    setPending(false);
    if (err) {
      setError(err.status === 429 ? "Too many attempts. Wait a minute and try again." : "Username or password is incorrect.");
      return;
    }
    if ((data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
      setStep("totp");
      return;
    }
    done();
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const clean = code.replace(/\s+/g, "");
    const { error: err } =
      step === "totp"
        ? await authClient.twoFactor.verifyTotp({ code: clean })
        : await authClient.twoFactor.verifyBackupCode({ code: clean });
    setPending(false);
    if (err) {
      setError(err.status === 429 ? "Too many attempts. Wait a minute and try again." : "That code is not valid or has expired.");
      return;
    }
    done();
  }

  if (step !== "credentials") {
    return (
      <form onSubmit={submitCode} className="mt-8 space-y-5" noValidate>
        <Field
          label={step === "totp" ? "Authenticator code" : "Backup code"}
          htmlFor="code"
          hint={step === "totp" ? "Enter the 6-digit code from your authenticator app." : "Each backup code works once."}
          error={error}
        >
          <Input id="code" large autoFocus autoComplete="one-time-code" inputMode={step === "totp" ? "numeric" : "text"}
            value={code} onChange={(e) => setCode(e.target.value)} required />
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending || !code.trim()}>
          {pending ? "Verifying…" : "Verify and sign in"}
        </Button>
        <button type="button" className="text-sm font-medium text-steel underline"
          onClick={() => { setStep(step === "totp" ? "backup" : "totp"); setCode(""); setError(null); }}>
          {step === "totp" ? "Use a backup code instead" : "Use authenticator code instead"}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={submitCredentials} className="mt-8 space-y-5" noValidate>
      <Field label="Username" htmlFor="email">
        <Input id="email" type="text" large autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} value={email}
          onChange={(e) => setEmail(e.target.value)} required />
      </Field>
      <Field label="Password" htmlFor="password" error={error}>
        <Input id="password" type="password" large autoComplete="current-password" value={password}
          onChange={(e) => setPassword(e.target.value)} required />
      </Field>
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending || !email || !password}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
