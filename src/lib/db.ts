import type { PoolClient, QueryResultRow } from "pg";
import { pool } from "./pool";

export type Tx = {
  client: PoolClient;
  /** Run a query and return its rows. */
  rows<T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]): Promise<T[]>;
  /** Run a query and return the first row (or undefined). */
  one<T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]): Promise<T | undefined>;
};

/**
 * Run `fn` in a transaction as `userId`. Row Level Security reads the identity from `app.user_id`,
 * so every query inside is filtered by what that user may see or change. Pass `null` for an anonymous
 * context (sees nothing). This is the ONLY way application code should touch the database.
 */
export async function withUser<T>(userId: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.user_id', $1, true)", [userId ?? ""]);
    const tx: Tx = {
      client,
      rows: async (text, params) => (await client.query(text, params as unknown[])).rows,
      one: async (text, params) => (await client.query(text, params as unknown[])).rows[0],
    };
    const result = await fn(tx);
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
