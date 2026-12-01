// Deletes every demo account and record (demo usernames from ./demo-accounts.ts, is_sample flags). Real data is never touched.
import pg from "pg";
import { loadEnv, need } from "../env";
import { purgeSampleClients } from "./demo-commercial";
import { purgeSampleAssets } from "./demo-equipment";
import { collectSampleEvidence } from "./demo-checklists";
import { DEMO_USERS_WHERE } from "./demo-accounts";

loadEnv();
const c = new pg.Client({ connectionString: need("DATABASE_OWNER_URL") });
await c.connect();
await purgeSampleAssets(c);
const afterClients = await collectSampleEvidence(c, process.env.FILE_STORAGE_DIR ?? "./.local/files");
await purgeSampleClients(c, process.env.FILE_STORAGE_DIR ?? "./.local/files");
await afterClients();
await c.query("delete from employees where is_sample");
const r = await c.query(`delete from "user" where ${DEMO_USERS_WHERE}`);
await c.end();
console.log("Removed " + r.rowCount + " demo accounts and their records.");
