// Developer-machine PostgreSQL (real PostgreSQL binaries, no Docker). On the Ubuntu server use the native postgresql package instead.
// Usage: npm run dev:db   (leave running; Ctrl+C stops it)
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import { loadEnv, need } from "./env";

loadEnv();
const dir = ".local/pgdata";
const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: need("POSTGRES_SUPERUSER"),
  password: need("POSTGRES_SUPERPASSWORD"),
  port: Number(process.env.DB_PORT ?? 54329),
  persistent: true,
});

if (!existsSync(`${dir}/PG_VERSION`)) await pg.initialise();
await pg.start();
console.log(`PostgreSQL ready on port ${process.env.DB_PORT ?? 54329}`);

const stop = async () => { await pg.stop(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
