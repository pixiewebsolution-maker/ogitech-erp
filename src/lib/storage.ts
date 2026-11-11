import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import type { Tx } from "./db";

/** Files live on local disk outside the web root and are only ever served through authenticated routes. */
const ROOT = () => resolve(/*turbopackIgnore: true*/ process.env.FILE_STORAGE_DIR ?? "./.local/files");

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

type Sniffed = { mime: string; ext: string };

/** Decide the real type from the file's first bytes; the browser-supplied type is never trusted. */
export function sniff(buf: Buffer): Sniffed | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-") return { mime: "application/pdf", ext: ".pdf" };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: ".jpg" };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: ".png" };
  if (buf.length >= 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return { mime: "image/webp", ext: ".webp" };
  return null;
}

export type SaveInput = {
  tx: Tx;
  userId: string;
  regionId: string | null;            // null for client-owned files (RFQ attachments)
  regionCode: string | null;
  clientId?: string | null;
  clientNo?: string | null;
  kind: string;
  readPerm: string;
  originalName: string;
  buffer: Buffer;
  allow: ("pdf" | "image")[];
};

/** Writes the file to disk and registers it in `files` (RLS applies). Removes the file again if registration fails. */
export async function saveFile(input: SaveInput): Promise<{ id: string; mime: string }> {
  if (input.buffer.length === 0) throw new UploadError("The file is empty.");
  if (input.buffer.length > MAX_UPLOAD_BYTES) throw new UploadError("The file is larger than 25 MB.");
  const type = sniff(input.buffer);
  const isImage = type?.mime.startsWith("image/");
  if (!type || (isImage && !input.allow.includes("image")) || (type.mime === "application/pdf" && !input.allow.includes("pdf"))) {
    throw new UploadError(`Unsupported file. Allowed: ${input.allow.map((a) => (a === "pdf" ? "PDF" : "JPG, PNG, WebP")).join(", ")}.`);
  }
  const folder = input.regionCode ?? `clients/${input.clientNo ?? input.clientId}`;
  const rel = `${folder}/${new Date().getUTCFullYear()}/${randomUUID()}${type.ext}`;
  const abs = join(/*turbopackIgnore: true*/ ROOT(), rel);
  await mkdir(/*turbopackIgnore: true*/ dirname(abs), { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ abs, input.buffer, { flag: "wx" });
  try {
    const row = await input.tx.one<{ id: string }>(
      `insert into files (region_id, client_id, kind, storage_path, original_name, mime, size_bytes, sha256, read_perm, uploaded_by)
       values ($1,$10,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [input.regionId, input.kind, rel, safeName(input.originalName), type.mime, input.buffer.length,
        createHash("sha256").update(input.buffer).digest("hex"), input.readPerm, input.userId, input.clientId ?? null],
    );
    return { id: row!.id, mime: type.mime };
  } catch (e) {
    await rm(/*turbopackIgnore: true*/ abs, { force: true });
    throw e;
  }
}

export async function openFile(relPath: string): Promise<{ stream: ReadableStream; size: number } | null> {
  const abs = resolve(/*turbopackIgnore: true*/ ROOT(), relPath);
  if (!abs.startsWith(ROOT() + sep)) return null; // never escape the storage root
  try {
    const s = await stat(/*turbopackIgnore: true*/ abs);
    return { stream: Readable.toWeb(createReadStream(/*turbopackIgnore: true*/ abs)) as ReadableStream, size: s.size };
  } catch {
    return null;
  }
}

/** Remove a stored file from disk (after its registry row is deleted). Never throws. */
export async function removeStored(relPath: string) {
  const abs = resolve(/*turbopackIgnore: true*/ ROOT(), relPath);
  if (abs.startsWith(ROOT() + sep)) await rm(/*turbopackIgnore: true*/ abs, { force: true }).catch(() => undefined);
}

export class UploadError extends Error {}

const safeName = (n: string) => n.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 150) || "file";
