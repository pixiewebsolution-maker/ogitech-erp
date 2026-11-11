import pg from "pg";

// Runtime pool: connects as app_user (not owner, no BYPASSRLS). RLS applies to every query made through it.
const globalForPool = globalThis as unknown as { __oagiPool?: pg.Pool };

export const pool: pg.Pool =
  globalForPool.__oagiPool ??
  new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DB_POOL_MAX ?? 10),
    idleTimeoutMillis: 30_000,
  });

if (process.env.NODE_ENV !== "production") globalForPool.__oagiPool = pool;
