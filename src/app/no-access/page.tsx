import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { SignOutButton } from "@/components/shell/shell-frame";
import { buttonClass } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "No access" };

export default async function NoAccess() {
  const session = await getSession();
  if (!session) redirect("/login");
  return (
    <main className="mx-auto flex min-h-dvh max-w-[460px] flex-col justify-center px-6">
      <h1 className="text-[28px] font-semibold text-ink">No access assigned</h1>
      <p className="mt-2 text-sm text-ink-2">
        You are signed in as {session.user.email}, but this account has no role yet, or it has been disabled.
        Ask your administrator to assign a role.
      </p>
      <SignOutButton className={buttonClass("secondary", "md", "mt-6 w-fit")}>Sign out</SignOutButton>
    </main>
  );
}
