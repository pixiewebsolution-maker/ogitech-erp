import { betterAuth } from "better-auth";
import { twoFactor } from "better-auth/plugins";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { randomUUID } from "node:crypto";
import { pool } from "./pool";
import { withUser } from "./db";

// Accounts are created by administrators only (public sign-up is disabled).
export const auth = betterAuth({
  appName: "OAGITECH ERP",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: pool,
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    autoSignIn: false,
    requireEmailVerification: false,
  },
  session: { expiresIn: 60 * 60 * 12, updateAge: 60 * 30 },
  advanced: {
    useSecureCookies: process.env.NODE_ENV === "production" && (process.env.BETTER_AUTH_URL ?? "").startsWith("https://"),
    database: { generateId: () => randomUUID() },
  },
  hooks: {
    // Roles that require two-factor authentication (Super Admin, Accounts) may not turn it off.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/two-factor/disable" || process.env.REQUIRE_2FA === "false") return;
      const session = await getSessionFromCtx(ctx);
      if (!session) return;
      const required = await withUser(session.user.id, (tx) =>
        tx.one(
          `select 1 from user_roles ur join roles r on r.id = ur.role_id
            where ur.user_id = $1 and r.requires_2fa limit 1`,
          [session.user.id],
        ),
      );
      if (required) throw new APIError("FORBIDDEN", { message: "Two-factor authentication is mandatory for your role." });
    }),
  },
  databaseHooks: {
    session: {
      create: {
        // Sign-ins are written to the append-only audit log. A logging failure must never block a sign-in.
        after: async (session) => {
          try {
            await withUser(session.userId, (tx) =>
              tx.rows(`select app.audit_event('auth.sign_in', null, $1::jsonb)`, [
                JSON.stringify({ ip: session.ipAddress ?? null, userAgent: session.userAgent ?? null }),
              ]),
            );
          } catch (e) {
            console.error("audit sign-in failed", e);
          }
        },
      },
    },
  },
  plugins: [twoFactor({ issuer: "OAGITECH ERP" }), nextCookies()],
});

export type Auth = typeof auth;
