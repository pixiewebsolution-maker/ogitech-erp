// Demo commercial data for the demo client, created by driving the REAL workflow (as the client, Head Office, the
// Branch Manager and Accounts) so every trigger and rule runs exactly as in production. Demo only.
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type pg from "pg";

type Ids = { clientId: string; clientUser: string; regionId: string; regionCode: string; managerEmp: string; managerUser: string; adminUser: string; accountsUser: string };

/** Smallest valid single-page PDF with one line of text. */
function pdf(text: string): Buffer {
  const esc = text.replace(/[()\\]/g, " ");
  const stream = `BT /F1 20 Tf 60 740 Td (${esc}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n"; const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

/** Delete every demo client and everything hanging off it, in dependency order. */
export async function purgeSampleClients(c: pg.Client, storageDir: string) {
  const clients = "(select id from clients where is_sample)";
  const files = await c.query(
    `select f.id, f.storage_path from files f where f.client_id in ${clients}
        or f.id in (select file_id from project_documents where project_id in (select id from projects where client_id in ${clients}))`);
  await c.query(`delete from payment_notices where client_id in ${clients}`);
  await c.query(`delete from payments where invoice_id in (select id from invoices where client_id in ${clients})`);
  await c.query(`delete from invoices where client_id in ${clients}`);
  await c.query(`delete from projects where client_id in ${clients}`);
  await c.query(`delete from files where id = any($1)`, [files.rows.map((f) => f.id)]);
  await c.query(`delete from quotations where client_id in ${clients}`);
  await c.query(`delete from rfqs where client_id in ${clients}`);
  await c.query(`delete from clients where is_sample`);
  for (const f of files.rows) rmSync(resolve(storageDir, f.storage_path), { force: true });
}

export async function seedCommercial(c: pg.Client, o: Ids, storageDir: string) {
  const as = (uid: string) => c.query("select set_config('app.user_id', $1, true)", [uid]);

  async function newRfq(title: string, desc: string, services: string[], kind = "rfq") {
    await as(o.clientUser);
    const r = await c.query(`insert into rfqs (client_id, submitted_by, title, description, site_location, kind) values ($1,$2,$3,$4,'Jubail Industrial Area',$5) returning id`, [o.clientId, o.clientUser, title, desc, kind]);
    for (const s of services) await c.query(`insert into rfq_services (rfq_id, service_code) values ($1,$2)`, [r.rows[0].id, s]);
    return r.rows[0].id as string;
  }
  async function toAssigned(rfq: string) {
    await as(o.adminUser);
    await c.query(`update rfqs set status = 'under_review' where id = $1`, [rfq]);
    await c.query(`update rfqs set status = 'assigned', assigned_region_id = $2, assigned_manager_id = $3 where id = $1`, [rfq, o.regionId, o.managerEmp]);
    await c.query(`update clients set region_id = $2 where id = $1 and region_id is null`, [o.clientId, o.regionId]);
  }
  async function sentQuote(rfq: string, lines: [string | null, string, number, string, number][]) {
    await toAssigned(rfq);
    await as(o.managerUser);
    const q = (await c.query(`insert into quotations (rfq_id) values ($1) returning id`, [rfq])).rows[0].id as string;
    let n = 1;
    for (const [code, desc, qty, unit, price] of lines)
      await c.query(`insert into quotation_items (quotation_id, line_no, service_code, description, qty, unit, unit_price) values ($1,$2,$3,$4,$5,$6,$7)`, [q, n++, code, desc, qty, unit, price]);
    await c.query(`update quotations set valid_until = current_date + 30, terms = 'Payment within 30 days of invoice. Prices exclude VAT unless stated. Work subject to site access and permits.' where id = $1`, [q]);
    await c.query(`update quotations set status = 'pending_approval' where id = $1`, [q]);
    await as(o.adminUser);
    await c.query(`update quotations set status = 'sent' where id = $1`, [q]);
    return q;
  }
  async function accepted(q: string) {
    await as(o.clientUser);
    await c.query(`update quotations set status = 'accepted', decision_note = 'Approved, PO to follow' where id = $1`, [q]);
    return (await c.query(`select id, project_code from projects where quotation_id = $1`, [q])).rows[0] as { id: string; project_code: string };
  }
  async function schedule(project: string, startOffset: number, days: number, status?: string) {
    await as(o.managerUser);
    await c.query(`update projects set start_date = current_date + $2::int, end_date = current_date + $2::int + $3::int where id = $1`, [project, startOffset, days]);
    for (const s of status ? status.split(">") : []) await c.query(`update projects set status = $2 where id = $1`, [project, s]);
  }
  async function document(project: string, kind: string, title: string, released: boolean, issuedOffset: number) {
    const buf = pdf(title);
    const rel = `${o.regionCode}/${new Date().getUTCFullYear()}/${randomUUID()}.pdf`;
    const abs = join(resolve(storageDir), rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, buf);
    await as(o.managerUser);
    const f = await c.query(
      `insert into files (region_id, kind, storage_path, original_name, mime, size_bytes, sha256, read_perm, uploaded_by)
       values ($1,'project_document',$2,$3,'application/pdf',$4,$5,'project.read',$6) returning id`,
      [o.regionId, rel, title.replace(/[^A-Za-z0-9 .-]/g, "") + ".pdf", buf.length, createHash("sha256").update(buf).digest("hex"), o.managerUser]);
    const d = await c.query(`insert into project_documents (project_id, kind, title, file_id, issued_on) values ($1,$2,$3,$4,current_date + $5::int) returning id`, [project, kind, title, f.rows[0].id, issuedOffset]);
    if (released) await c.query(`update project_documents set released = true where id = $1`, [d.rows[0].id]);
  }

  // 1) a completed, invoiced project with released reports and a part-paid invoice
  const qC = await sentQuote(await newRfq("Pressure test and certification of process piping", "Hydrostatic test of 1.8 km process piping with test records and certificate.", ["PRT-010", "PRT-024"]), [
    ["PRT-010", "Process piping hydrostatic testing, 1.8 km", 1, "job", 98000], [null, "Test packs, blinds and temporary supports", 1, "lot", 14500], ["PRT-024", "Pressure and leak test records and certificate", 1, "job", 9500]]);
  const projC = await accepted(qC);
  await schedule(projC.id, -40, 12, "in_progress>work_completed>completed");
  await document(projC.id, "report", "Pressure Test Report", true, -26);
  await document(projC.id, "certificate", "Hydrostatic Test Certificate", true, -26);
  await document(projC.id, "other", "Internal test log (not for release)", false, -27);
  await as(o.managerUser);
  await c.query(`update projects set invoice_requested_at = now() where id = $1`, [projC.id]);
  await as(o.accountsUser);
  const inv = (await c.query(`insert into invoices (project_id) values ($1) returning id`, [projC.id])).rows[0].id as string;
  await c.query(`insert into invoice_items (invoice_id, line_no, description, qty, unit, unit_price) select $1, line_no, description, qty, unit, unit_price from quotation_items where quotation_id = $2`, [inv, qC]);
  await c.query(`update invoices set status = 'issued', issue_date = current_date - 24, due_date = current_date + 6 where id = $1`, [inv]);
  await c.query(`insert into payments (invoice_id, amount, method, reference, received_on) values ($1, 60000, 'bank_transfer', 'TRF-44718', current_date - 10)`, [inv]);

  // 2) a running NDT project with a released report
  const qA = await sentQuote(await newRfq("Pipeline section A inspection", "UT thickness survey and PAUT of selected welds on pipeline section A.", ["NDT-002", "NDT-003"]), [
    ["NDT-002", "Ultrasonic thickness measurement, 320 points", 1, "job", 41000], ["NDT-003", "PAUT of 18 butt welds", 18, "weld", 2350]]);
  const projA = await accepted(qA);
  await schedule(projA.id, -9, 14, "in_progress");
  await document(projA.id, "report", "Interim Thickness Survey Report", true, -3);

  // 3) three planned services
  for (const [title, desc, svc, offset, price] of [
    ["Equipment calibration, pressure instruments", "On-site calibration of pressure gauges and transmitters.", "CAL-001", 5, 36000],
    ["PPE inspection, fall protection and respiratory", "Annual inspection of harnesses, lanyards and SCBA sets.", "PPE-001", 13, 18500],
    ["Pipeline section B, NDT", "Magnetic particle and liquid penetrant testing of section B welds.", "NDT-008", 18, 52000],
  ] as [string, string, string, number, number][]) {
    const q = await sentQuote(await newRfq(title, desc, [svc]), [[svc, title, 1, "job", price]]);
    const p = await accepted(q);
    await schedule(p.id, offset, 3);
  }

  // 4) a quotation waiting for the client's decision
  await sentQuote(await newRfq("Crane and lifting gear inspection", "Inspection of two mobile cranes and 40 lifting accessories before mobilisation.", ["SIN-001", "SIN-021"]), [
    ["SIN-001", "Mobile crane thorough examination", 2, "unit", 4800], ["SIN-021", "Wire rope sling inspection and tagging", 40, "item", 120]]);

  // 5) one service request referring to the completed project
  await as(o.clientUser);
  const sr = (await c.query(`insert into rfqs (client_id, submitted_by, title, description, site_location, kind, related_project_id) values ($1,$2,'Re-test of section 4 after repair','Re-test required after weld repairs on section 4.','Jubail Industrial Area','service_request',$3) returning id`, [o.clientId, o.clientUser, projC.id])).rows[0].id;
  await c.query(`insert into rfq_services (rfq_id, service_code) values ($1,'PRT-010')`, [sr]);

  await as("");
}
