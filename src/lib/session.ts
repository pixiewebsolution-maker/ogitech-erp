import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { withUser } from "./db";

export type RoleGrant = {
  key: string;
  name: string;
  requires2fa: boolean;
  regionId: string | null;
  regionCode: string | null;
  regionName: string | null;
};
export type PermGrant = { key: string; regionId: string | null };

export type AuthContext = {
  userId: string;
  name: string;
  email: string;
  twoFactorEnabled: boolean;
  roles: RoleGrant[];
  perms: PermGrant[];
  isGlobal: boolean;
  /** Permission check for UI decisions. RLS remains the real enforcement. */
  can: (perm: string, regionId?: string | null) => boolean;
  needs2faSetup: boolean;
  mustChangePassword: boolean;
  /** Set for external client users (they have no staff role). */
  client: { id: string; name: string; contactName: string } | null;
};

/**
 * Mandatory two-factor authentication for privileged roles. Defaults to ON; set REQUIRE_2FA=false in the
 * environment to switch it off (e.g. on a test server). Users who have enrolled still use their code.
 */
export const TWO_FACTOR_REQUIRED = process.env.REQUIRE_2FA !== "false";

export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

const OFFICE_ROLES = ["branch_manager", "branch_admin", "qaqc_engineer", "hse_officer", "training_coordinator"];
const ACCOUNTS_ROLES = ["accounts_manager", "accounts_officer"];

export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const session = await getSession();
  if (!session) return null;
  const userId = session.user.id;

  const data = await withUser(userId, async (tx) => {
    const profile = await tx.one<{ full_name: string; is_active: boolean; must_change_password: boolean }>(
      `select full_name, is_active, must_change_password from profiles where user_id = $1`, [userId]);
    const roles = await tx.rows<{
      key: string; name: string; requires_2fa: boolean; region_id: string | null; code: string | null; region_name: string | null;
    }>(
      `select r.key, r.name, r.requires_2fa, ur.region_id, rg.code, rg.name as region_name
         from user_roles ur
         join roles r on r.id = ur.role_id
         left join regions rg on rg.id = ur.region_id
        where ur.user_id = $1 order by r.name, rg.code`, [userId]);
    const perms = await tx.rows<{ key: string; region_id: string | null }>(
      `select distinct p.key, ur.region_id
         from user_roles ur
         join role_permissions rp on rp.role_id = ur.role_id
         join permissions p on p.id = rp.permission_id
        where ur.user_id = $1`, [userId]);
    const client = await tx.one<{ id: string; name: string; contact_name: string }>(
      `select c.id, c.name, cc.full_name as contact_name from client_contacts cc join clients c on c.id = cc.client_id
        where cc.user_id = $1 and c.status = 'active'`, [userId]);
    return { profile, roles, perms, client };
  });

  if (!data.profile || !data.profile.is_active) return null;

  const roles: RoleGrant[] = data.roles.map((r) => ({
    key: r.key, name: r.name, requires2fa: r.requires_2fa,
    regionId: r.region_id, regionCode: r.code, regionName: r.region_name,
  }));
  const perms: PermGrant[] = data.perms.map((p) => ({ key: p.key, regionId: p.region_id }));
  const twoFactorEnabled = Boolean((session.user as { twoFactorEnabled?: boolean | null }).twoFactorEnabled);

  return {
    userId,
    name: data.profile.full_name,
    email: session.user.email,
    twoFactorEnabled,
    roles,
    perms,
    isGlobal: roles.some((r) => r.regionId === null),
    can: (perm, regionId = null) =>
      perms.some((p) => p.key === perm && (p.regionId === null || (regionId !== null && p.regionId === regionId))),
    mustChangePassword: data.profile.must_change_password,
    client: data.client ? { id: data.client.id, name: data.client.name, contactName: data.client.contact_name } : null,
    needs2faSetup: TWO_FACTOR_REQUIRED && roles.some((r) => r.requires2fa) && !twoFactorEnabled,
  };
});

/** Where a user lands after signing in. */
export function homeFor(ctx: AuthContext): string {
  if (ctx.client && !ctx.roles.length) return "/client";
  if (ctx.roles.some((r) => r.key === "super_admin")) return "/admin";
  if (ctx.roles.some((r) => ACCOUNTS_ROLES.includes(r.key))) return "/accounts";
  const office = ctx.roles.find((r) => OFFICE_ROLES.includes(r.key) && r.regionCode);
  if (office) return `/r/${office.regionCode}`;
  if (ctx.roles.length) return "/me";
  return "/no-access";
}

/** Server-side gate used by every portal layout. */
export async function requireContext(options: { allow2faSetupGap?: boolean; allowPasswordGap?: boolean } = {}): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  if (ctx.mustChangePassword && !options.allowPasswordGap) redirect("/account/security?password=1");
  if (ctx.needs2faSetup && !options.allow2faSetupGap) redirect("/account/security?setup=1");
  return ctx;
}

export async function requireRole(allowed: string[]): Promise<AuthContext> {
  const ctx = await requireContext();
  if (!ctx.roles.some((r) => allowed.includes(r.key))) redirect(homeFor(ctx));
  return ctx;
}

export const OFFICE_ROLE_KEYS = OFFICE_ROLES;
export const ACCOUNTS_ROLE_KEYS = ACCOUNTS_ROLES;
