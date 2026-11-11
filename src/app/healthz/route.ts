import { pool } from "@/lib/pool";

export const dynamic = "force-dynamic";

// Liveness + database check for the release script, systemd and uptime monitors. Reveals nothing about the system.
export async function GET() {
  try {
    await pool.query("select 1");
    return Response.json({ status: "ok" });
  } catch {
    return Response.json({ status: "database unavailable" }, { status: 503 });
  }
}
