import { getAuthContext } from "@/lib/session";
import { withUser } from "@/lib/db";
import { openFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

// Every file is served through here. The `files` row is read with the caller's identity, so RLS decides access:
// no row visible = 404, regardless of whether the file exists on disk.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getAuthContext();
  if (!ctx) return new Response("Unauthorized", { status: 401 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });

  const row = await withUser(ctx.userId, (tx) =>
    tx.one<{ storage_path: string; original_name: string; mime: string }>(
      `select storage_path, original_name, mime from files where id = $1`, [id]));
  if (!row) return new Response("Not found", { status: 404 });

  const file = await openFile(row.storage_path);
  if (!file) return new Response("Not found", { status: 404 });

  return new Response(file.stream, {
    headers: {
      "Content-Type": row.mime,
      "Content-Length": String(file.size),
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(row.original_name)}`,
      "Cache-Control": "private, max-age=0, must-revalidate",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
    },
  });
}
