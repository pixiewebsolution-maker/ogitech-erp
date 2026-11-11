import { redirect } from "next/navigation";
import { getAuthContext, homeFor } from "@/lib/session";

export default async function Home() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  redirect(ctx.mustChangePassword ? "/account/security?password=1" : ctx.needs2faSetup ? "/account/security?setup=1" : homeFor(ctx));
}
