// Demo login names. People sign in with the bare username (e.g. "regional1"); the login form appends LOGIN_DOMAIN,
// so the stored e-mail stays a valid address (see src/app/login/login-form.tsx).
export const LOGIN_DOMAIN = "oagitech.local";

const at = (name: string) => `${name}@${LOGIN_DOMAIN}`;

/** Head Office and client demo logins. */
export const DEMO_LOGIN = {
  accountsManager: at("accounts"),
  accountsOfficer: at("accounts.officer"),
  client: at("client"),
} as const;

/** "REG-001" or "reg001" + "branch-manager" → regional1@…; any other role → regional1.<role>@… */
export function regionalEmail(region: string, slug: string): string {
  const n = Number(region.replace(/\D/g, ""));
  return at(slug === "branch-manager" ? `regional${n}` : `regional${n}.${slug}`);
}

/** Every demo login, including the old @demo.oagitech.local accounts. Never matches the Super Admin from SEED_ADMIN_EMAIL. */
export const DEMO_USERS_WHERE =
  `(email like 'regional%@${LOGIN_DOMAIN}' or email in ('${DEMO_LOGIN.accountsManager}', '${DEMO_LOGIN.accountsOfficer}', '${DEMO_LOGIN.client}') or email like '%@demo.oagitech.local')`;

/** What to type in the login box: the part before @ for demo-domain addresses, the full address otherwise. */
export const loginName = (email: string) => (email.endsWith(`@${LOGIN_DOMAIN}`) ? email.slice(0, -LOGIN_DOMAIN.length - 1) : email);
