// Placeholder checklist, placeholder photos and a sample report workflow, so the flow can be tried end to end before the
// client's real checklists arrive. Everything is flagged is_sample or hangs off sample projects; `db:demo:remove` deletes it.
// Photos are generated here (plain coloured test pictures, captioned "placeholder"); no real imagery or company names.
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { deflateSync } from "node:zlib";
import type pg from "pg";

const CRC = (() => { const t: number[] = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
/** A valid PNG: a soft diagonal gradient with a frame, in the given base colour. Obviously a stand-in, never mistaken for real evidence. */
export function placeholderPng(rgb: [number, number, number], w = 640, h = 480): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3);
    for (let x = 0; x < w; x++) {
      const edge = x < 6 || y < 6 || x >= w - 6 || y >= h - 6;
      const k = edge ? 0.35 : 0.65 + 0.35 * ((x + y) / (w + h));
      row[1 + x * 3] = Math.round(rgb[0] * k); row[2 + x * 3] = Math.round(rgb[1] * k); row[3 + x * 3] = Math.round(rgb[2] * k);
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}

type Item = { section: string; label: string; type: string; unit?: string; min?: number; max?: number; options?: string[]; required?: boolean };
export const SAMPLE_ITEMS: Item[] = [
  { section: "Site and safety", label: "Work permit in place", type: "check" },
  { section: "Site and safety", label: "Toolbox talk held before starting", type: "check" },
  { section: "Site and safety", label: "PPE worn by all crew members", type: "pass_fail" },
  { section: "Equipment", label: "Equipment ID used", type: "text" },
  { section: "Equipment", label: "Instrument calibration valid on the day", type: "pass_fail" },
  { section: "Equipment", label: "Photo of the equipment and its label", type: "photo" },
  { section: "Measurements", label: "Wall thickness, point 1", type: "measurement", unit: "mm", min: 6, max: 12 },
  { section: "Measurements", label: "Wall thickness, point 2", type: "measurement", unit: "mm", min: 6, max: 12 },
  { section: "Measurements", label: "Surface condition", type: "select", options: ["Clean", "Light rust", "Heavy scale"] },
  { section: "Result", label: "Overall result", type: "pass_fail" },
  { section: "Result", label: "Remarks for the client", type: "text", required: false },
  { section: "Result", label: "Photo of the inspected area", type: "photo" },
];

export const SAMPLE_NAME = "Sample inspection checklist (placeholder)";

export async function createSampleTemplate(c: pg.Client): Promise<string> {
  const t = await c.query(
    `insert into checklist_templates (name, description, is_sample) values ($1,'Placeholder to try the flow. Replace with the client''s checklists.', true) returning id`, [SAMPLE_NAME]);
  const id = t.rows[0].id as string;
  let n = 1;
  for (const i of SAMPLE_ITEMS)
    await c.query(`insert into checklist_items (template_id, sort_order, section, label, type, unit, min_value, max_value, options, required) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id, n++, i.section, i.label, i.type, i.unit ?? null, i.min ?? null, i.max ?? null, i.options ?? null, i.required ?? true]);
  await c.query(`update checklist_templates set status = 'approved' where id = $1`, [id]);
  return id;
}

export type Ctx = { c: pg.Client; storageDir: string; as: (uid: string) => Promise<unknown> };

async function photo(x: Ctx, task: string, regionId: string, regionCode: string, uploader: string, rgb: [number, number, number], itemLabel: string | null, phase: string, caption: string) {
  const buf = placeholderPng(rgb);
  const rel = `${regionCode}/${new Date().getUTCFullYear()}/${randomUUID()}.png`;
  const abs = join(resolve(x.storageDir), rel);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, buf);
  const f = await x.c.query(
    `insert into files (region_id, kind, storage_path, original_name, mime, size_bytes, sha256, read_perm, uploaded_by) values ($1,'evidence',$2,$3,'image/png',$4,$5,'report.read',$6) returning id`,
    [regionId, rel, "placeholder-photo.png", buf.length, createHash("sha256").update(buf).digest("hex"), uploader]);
  const item = itemLabel ? (await x.c.query(`select e->>'id' as id from checklist_instances i, jsonb_array_elements(i.snapshot) e where i.task_id = $1 and e->>'label' = $2`, [task, itemLabel])).rows[0]?.id : null;
  await x.c.query(`insert into evidence (task_id, item_id, file_id, phase, caption) values ($1,$2,$3,$4,$5)`, [task, item ?? null, f.rows[0].id, phase, caption]);
}

/** answers: label -> [value, remarks?] */
async function answer(x: Ctx, task: string, answers: Record<string, [string, string?]>) {
  const inst = (await x.c.query(`select id, snapshot from checklist_instances where task_id = $1`, [task])).rows[0];
  for (const [label, [value, remarks]] of Object.entries(answers)) {
    const item = (inst.snapshot as { id: string; label: string }[]).find((i) => i.label === label);
    if (!item) throw new Error(`no checklist item "${label}"`);
    await x.c.query(`insert into checklist_responses (instance_id, item_id, value, remarks) values ($1,$2,$3,$4)`, [inst.id, item.id, value, remarks ?? null]);
  }
}

export const demoChecklist = { photo, answer };

/** Collect what must be removed outside the database, then give back the cleanup to run after the projects are deleted. */
export async function collectSampleEvidence(c: pg.Client, storageDir: string) {
  const files = (await c.query(`select f.id, f.storage_path from files f join evidence e on e.file_id = f.id join projects p on p.id = e.project_id where p.is_sample`)).rows as { id: string; storage_path: string }[];
  return async () => {
    if (files.length) await c.query(`delete from files where id = any($1)`, [files.map((f) => f.id)]);
    for (const f of files) rmSync(resolve(storageDir, f.storage_path), { force: true });
    await c.query(`delete from checklist_templates where is_sample`);
    const left = await c.query(`select 1 from reports limit 1`);
    if (!left.rowCount) await c.query(`delete from document_counters where scope like 'report:%'`);
  };
}
