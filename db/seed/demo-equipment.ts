// Demo equipment registers, created through the real tables and triggers (tag generation, certificate-driven due dates,
// maintenance status flow, allocation rules, transfer state machine). Demo only; every asset is flagged is_sample.
// The makers below are invented. Real inventories are entered by each region through the portal.
import type pg from "pg";

type Cert = [issuedDaysAgo: number, expiresInDays: number];
type Item = {
  type: string; name: string; maker: string; model: string; prefix: string; cost: number; condition?: "new" | "good" | "fair" | "poor";
  cal?: Cert; insp?: Cert; qty?: number; custodian?: string;
  /** open work: repair -> under maintenance, calibration -> under calibration; out_of_service is set directly */
  work?: { kind: "repair" | "calibration" | "preventive"; description: string; vendor?: string };
  outOfService?: boolean;
};

const ITEMS: Item[] = [
  { type: "Ultrasonic Flaw Detector", name: "Ultrasonic flaw detector, 2-channel", maker: "Norvik Instruments", model: "UFD-300", prefix: "UFD", cost: 38500, cal: [150, 215], custodian: "ndt-technician" },
  { type: "Ultrasonic Flaw Detector", name: "Ultrasonic flaw detector, portable", maker: "Norvik Instruments", model: "UFD-150", prefix: "UFP", cost: 24800, cal: [340, 12], custodian: "ndt-technician" },
  { type: "Thickness Gauge", name: "Corrosion thickness gauge", maker: "Altair Metrology", model: "TG-90", prefix: "TGA", cost: 9800, cal: [385, -20], condition: "fair" },
  { type: "Thickness Gauge", name: "Corrosion thickness gauge", maker: "Altair Metrology", model: "TG-90", prefix: "TGB", cost: 9800, cal: [60, 305] },
  { type: "PAUT Machine", name: "Phased array UT unit, 64 element", maker: "Norvik Instruments", model: "PA-64", prefix: "PAU", cost: 186000, cal: [95, 270], condition: "new", custodian: "ndt-technician" },
  { type: "Magnetic Particle Testing Kit", name: "Portable MPI yoke kit", maker: "Kestrel Instruments", model: "MY-220", prefix: "MPI", cost: 6400 },
  { type: "Pressure Calibrator", name: "Handheld pressure calibrator, 0–700 bar", maker: "Altair Metrology", model: "PC-700", prefix: "PCL", cost: 17200, cal: [200, 165], custodian: "calibration-technician" },
  { type: "Digital Multimeter", name: "Digital multimeter, 6½ digit", maker: "Kestrel Instruments", model: "DM-65", prefix: "DMM", cost: 5200, custodian: "calibration-technician" },
  { type: "Vernier Caliper", name: "Digital vernier caliper, 300 mm", maker: "Kestrel Instruments", model: "VC-300", prefix: "VCL", cost: 650, cal: [30, 335] },
  { type: "Surface-Supplied Diving System", name: "Surface-supplied diving spread, 2-diver", maker: "Meridian Marine", model: "SSD-2", prefix: "SSD", cost: 142000, insp: [165, 20], custodian: "diving-supervisor" },
  { type: "Air Compressor", name: "High-pressure diving compressor", maker: "Meridian Marine", model: "HPC-300", prefix: "HPC", cost: 61000, insp: [80, 100], work: { kind: "repair", description: "Replace intake filter and pressure switch", vendor: "Meridian Marine service" } },
  { type: "Multi-Gas Detector", name: "4-gas personal detector", maker: "Kestrel Instruments", model: "GD-4", prefix: "GAS", cost: 3900, cal: [175, 5], work: { kind: "calibration", description: "Bump test and span calibration", vendor: "In-house calibration lab" } },
  { type: "Hydrotest Pump", name: "Hydrostatic test pump, 1,000 bar", maker: "Meridian Marine", model: "HTP-1000", prefix: "HTP", cost: 28500, insp: [372, -7] },
  { type: "Coating Thickness Gauge", name: "Coating thickness gauge, magnetic", maker: "Altair Metrology", model: "CT-25", prefix: "CTG", cost: 4300, cal: [250, 115], outOfService: true, condition: "poor" },
  { type: "Laptops", name: "Field laptop, rugged", maker: "Halden Computing", model: "RL-14", prefix: "LAP", cost: 7800, condition: "new" },
  { type: "Hand Tools", name: "Technician hand tool set", maker: "Halden Tools", model: "HT-120", prefix: "HTS", cost: 950, qty: 6 },
];

const TZ_USER = (tag: string, slug: string) => `${tag}.${slug}@demo.oagitech.local`;

/** Remove every demo asset and what hangs off it. Real (non-sample) assets are never touched. */
export async function purgeSampleAssets(c: pg.Client) {
  const ids = "(select id from assets where is_sample)";
  await c.query(`delete from asset_reservations where asset_id in ${ids}`);
  await c.query(`delete from asset_transfers where asset_id in ${ids}`);
  await c.query(`delete from asset_maintenance where asset_id in ${ids}`);
  await c.query(`delete from asset_certificates where asset_id in ${ids}`);
  await c.query(`delete from assets where is_sample`);
  // Tag numbers restart only when no real assets remain, so a real register is never renumbered.
  const real = await c.query(`select 1 from assets limit 1`);
  if (!real.rowCount) await c.query(`delete from document_counters where scope like 'asset:%'`);
}

export async function seedDemoEquipment(c: pg.Client, o: { adminUser: string }) {
  const as = (uid: string | null) => c.query("select set_config('app.user_id', $1, true)", [uid ?? ""]);
  const regions = (await c.query(`select id, code, short_code from regions order by sort_order`)).rows as { id: string; code: string; short_code: string }[];
  const userOf = async (email: string) => ((await c.query(`select id from "user" where email = $1`, [email])).rows[0]?.id as string | undefined) ?? null;
  const reg: Record<string, string[]> = {};

  for (const [ri, r] of regions.entries()) {
    const tag = r.code.toLowerCase().replace("-", "");
    const admin = await userOf(TZ_USER(tag, "branch-administrator"));
    const cities = (await c.query(`select id from branches where region_id = $1 and is_active order by name`, [r.id])).rows.map((b) => b.id as string);
    await as(admin);
    let n = 0;
    for (const [ii, it] of ITEMS.entries()) {
      // Regions own different mixes; the Eastern register is the fullest (it also hosts the project demo).
      if (ri > 0 && (ii + ri) % 4 === 0) continue;
      const emp = it.custodian ? (await c.query(`select id from employees where email = $1`, [TZ_USER(tag, it.custodian)])).rows[0]?.id ?? null : null;
      n++;
      const serial = it.qty ? null : `${it.prefix}-${ri + 1}${String(n).padStart(3, "0")}`;
      const a = await c.query(
        `insert into assets (type_id, region_id, branch_id, name, manufacturer, model, serial_no, purchase_date, supplier, purchase_cost, custodian_employee_id, condition, quantity, is_sample)
         select t.id, $2, $3, $4, $5, $6, $7, current_date - $8::int, $9, $10, $11, $12, $13, true from equipment_types t where t.name = $1 returning id, asset_tag`,
        [it.type, r.id, cities[(ii + ri) % Math.min(cities.length, 3)], it.name, it.maker, it.model, serial, 240 + ii * 53 + ri * 17, "Regional supplier", it.cost, emp, it.condition ?? "good", it.qty ?? 1]);
      const id = a.rows[0].id as string;
      (reg[r.code] ??= []).push(id);
      if (it.cal) await c.query(`insert into asset_certificates (asset_id, kind, cert_number, issued_on, expires_on, issuer) values ($1,'calibration',$2,current_date - $3::int,current_date + $4::int,'Accredited calibration laboratory')`,
        [id, `CAL-${r.short_code}-${String(n).padStart(4, "0")}`, it.cal[0], it.cal[1]]);
      if (it.insp) await c.query(`insert into asset_certificates (asset_id, kind, cert_number, issued_on, expires_on, issuer) values ($1,'inspection',$2,current_date - $3::int,current_date + $4::int,'Competent person')`,
        [id, `INS-${r.short_code}-${String(n).padStart(4, "0")}`, it.insp[0], it.insp[1]]);
      if (it.work) await c.query(`insert into asset_maintenance (asset_id, kind, description, vendor) values ($1,$2,$3,$4)`, [id, it.work.kind, it.work.description, it.work.vendor ?? null]);
      if (it.outOfService) await c.query(`update assets set status = 'out_of_service' where id = $1`, [id]);
    }
  }

  // Eastern region: allocate to the running and a planned project (through the same rules the portal uses).
  const east = regions[0];
  const mgr = await userOf(TZ_USER("reg001", "branch-manager"));
  await as(mgr);
  const projects = (await c.query(
    `select id, status, start_date, end_date, project_code from projects where region_id = $1 and is_sample and start_date is not null and status in ('planning','in_progress') order by start_date`, [east.id])).rows;
  const free = async (type: string, serialPrefix: string) => (await c.query(
    `select a.id from assets a join equipment_types t on t.id = a.type_id where a.region_id = $1 and t.name = $2 and a.serial_no like $3 and a.status = 'available' limit 1`, [east.id, type, serialPrefix + "%"])).rows[0]?.id as string | undefined;
  const wants: [string, string][] = [["Ultrasonic Flaw Detector", "UFD"], ["PAUT Machine", "PAU"], ["Thickness Gauge", "TGB"], ["Magnetic Particle Testing Kit", "MPI"]];
  for (const [pi, p] of projects.entries()) {
    const picks = pi === 0 ? wants.slice(0, 2) : pi === 1 ? wants.slice(2, 4) : [];
    for (const [type, pre] of picks) {
      const aid = await free(type, pre);
      if (!aid) continue;
      try {
        await c.query("savepoint alloc");
        await c.query(`insert into asset_reservations (asset_id, project_id, period, note) values ($1,$2,daterange($3::date,$4::date,'[]'),'Allocated for the planned scope')`, [aid, p.id, p.start_date, p.end_date]);
        await c.query("release savepoint alloc");
      } catch (e) {
        await c.query("rollback to savepoint alloc"); // a rule refused it (e.g. calibration does not cover the dates): skip, as the portal would
        console.log(`  note: skipped allocation of ${type} to ${p.project_code}: ${(e as Error).message}`);
      }
    }
  }

  // Transfers: one waiting for Head Office, one approved and in transit (the receiving region confirms it in the portal).
  const move = async (from: string, to: string, type: string, byEmail: string, approve: boolean) => {
    const f = regions.find((r) => r.code === from)!; const t = regions.find((r) => r.code === to)!;
    const a = (await c.query(`select a.id from assets a join equipment_types et on et.id = a.type_id where a.region_id = $1 and et.name = $2 and a.is_sample and a.status = 'available' and not exists (select 1 from asset_reservations r where r.asset_id = a.id) limit 1`, [f.id, type])).rows[0]?.id;
    if (!a) return;
    await as(await userOf(byEmail));
    const tr = await c.query(`insert into asset_transfers (asset_id, to_region_id, reason) values ($1,$2,$3) returning id`, [a, t.id, approve ? "Needed for the shutdown work in the Central region" : "Eastern region needs a second phased array unit for the pipeline campaign"]);
    if (approve) { await as(o.adminUser); await c.query(`update asset_transfers set status = 'approved' where id = $1`, [tr.rows[0].id]); }
  };
  await move("REG-002", "REG-001", "PAUT Machine", TZ_USER("reg002", "branch-manager"), false);
  await move("REG-003", "REG-005", "Thickness Gauge", TZ_USER("reg003", "branch-manager"), true);
  await as(null);
  return Object.fromEntries(Object.entries(reg).map(([k, v]) => [k, v.length]));
}
