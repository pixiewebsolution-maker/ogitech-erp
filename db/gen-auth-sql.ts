// Generates the SQL for Better Auth's tables so it can be reviewed and committed as a migration.
import { getMigrations } from "better-auth/db/migration";
import { loadEnv } from "./env";
loadEnv();
const { auth } = await import("../src/lib/auth");
const { compileMigrations } = await getMigrations(auth.options);
console.log(await compileMigrations());
process.exit(0);
