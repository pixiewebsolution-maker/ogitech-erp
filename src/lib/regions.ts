import "server-only";
import { cache } from "react";
import { withUser } from "./db";

export type Region = { id: string; code: string; short_code: string; name: string };

/** Returns the region only if the user is allowed to see it (RLS decides), otherwise undefined. */
export const getRegion = cache(async (userId: string, code: string): Promise<Region | undefined> =>
  withUser(userId, (tx) => tx.one<Region>(`select id, code, short_code, name from regions where code = $1`, [code])));

export const listRegions = cache(async (userId: string) =>
  withUser(userId, (tx) => tx.rows<Region>(`select id, code, short_code, name from regions order by sort_order`)));

export const listRegionsWithBranches = cache(async (userId: string) =>
  withUser(userId, async (tx) => {
    const regions = await tx.rows<Region>(`select id, code, short_code, name from regions where is_active order by sort_order`);
    const branches = await tx.rows<{ id: string; region_id: string; name: string }>(
      `select id, region_id, name from branches where region_id is not null and is_active order by name`);
    return regions.map((r) => ({ ...r, branches: branches.filter((b) => b.region_id === r.id) }));
  }));
