// DEMO accounts for development and demos: one login per role, and the full 14-person team in every region
// (70 regional accounts + 2 Head Office accounts). Clearly separate from real company records:
// demo logins use short usernames (admin, accounts, client, regional1, regional1.ndt-technician, …; see ./demo-accounts.ts),
// and `npm run db:demo:remove` deletes them all. Every account gets DEMO_PASSWORD (random per account when unset);
// the list is written to .local/LOGIN-CREDENTIALS.md (gitignored). NEVER run in production.
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import pg from "pg";
import { hashPassword } from "better-auth/crypto";
import { loadEnv, need } from "../env";
import { purgeSampleClients, seedCommercial } from "./demo-commercial";
import { purgeSampleAssets, seedDemoEquipment } from "./demo-equipment";
import { seedDemoCrews } from "./demo-crews";
import { collectSampleEvidence } from "./demo-checklists";
import { DEMO_LOGIN, DEMO_USERS_WHERE, loginName, regionalEmail } from "./demo-accounts";

loadEnv();

// The exact 14-person regional structure from the brief (13 designations).
const TEAM: { slug: string; title: string; role: string; count: number }[] = [
  { slug: "branch-manager", title: "Branch Manager", role: "branch_manager", count: 1 },
  { slug: "branch-administrator", title: "Branch Administrator", role: "branch_admin", count: 1 },
  { slug: "ndt-technician", title: "NDT Technician", role: "ndt_technician", count: 1 },
  { slug: "calibration-technician", title: "Calibration Technician", role: "calibration_technician", count: 1 },
  { slug: "training-coordinator", title: "Training Coordinator", role: "training_coordinator", count: 1 },
  { slug: "qaqc-engineer", title: "QA/QC Engineer", role: "qaqc_engineer", count: 1 },
  { slug: "hse-officer", title: "HSE Officer", role: "hse_officer", count: 1 },
  { slug: "ndt-helper", title: "NDT Helper", role: "field_helper", count: 1 },
  { slug: "calibration-helper", title: "Calibration Helper", role: "field_helper", count: 1 },
  { slug: "underwater-ndt-inspector", title: "Underwater NDT Inspector", role: "field_inspector", count: 2 },
  { slug: "equipment-tools-ppe-inspector", title: "Equipment, Tools & PPE Inspector", role: "field_inspector", count: 1 },
  { slug: "lifting-equipment-inspector", title: "Lifting Equipment Inspector", role: "field_inspector", count: 1 },
  { slug: "diving-supervisor", title: "Diving Supervisor", role: "field_inspector", count: 1 },
];

const password = () => {
  if (process.env.DEMO_PASSWORD) return process.env.DEMO_PASSWORD;
  const b = randomBytes(9).toString("base64url").replace(/[-_]/g, "x");
  return `Oagi-${b.slice(0, 4)}-${b.slice(4, 8)}-${b.slice(8, 12)}`;
};

type Cred = { portal: string; role: string; scope: string; email: string; password: string };

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to create demo accounts in production.");
  const c = new pg.Client({ connectionString: need("DATABASE_OWNER_URL") });
  await c.connect();
  const creds: Cred[] = [];
  const managers = new Map<string, string>();
  const HQ_CITY: Record<string, string> = { "REG-001": "Dammam", "REG-002": "Jeddah", "REG-003": "Hail", "REG-004": "Abha", "REG-005": "Riyadh" };
  try {
    await c.query("begin");
    await purgeSampleAssets(c);
    const afterClients = await collectSampleEvidence(c, process.env.FILE_STORAGE_DIR ?? "./.local/files");
    await purgeSampleClients(c, process.env.FILE_STORAGE_DIR ?? "./.local/files");
    await afterClients();
    await c.query(`delete from employees where is_sample`);
    await c.query(`delete from "user" where ${DEMO_USERS_WHERE}`);

    const regions = (await c.query(`select id, code, name from regions order by sort_order`)).rows as { id: string; code: string; name: string }[];
    if (regions.length !== 5) throw new Error("Run `npm run db:seed` first (regions are missing).");
    const roleId = new Map((await c.query(`select id, key from roles`)).rows.map((r) => [r.key as string, r.id as string]));

    async function create(email: string, fullName: string, role: string, regionId: string | null, portal: string, scope: string): Promise<string> {
      const pw = password();
      const id = randomUUID();
      await c.query(`insert into "user" (id, name, email, "emailVerified") values ($1,$2,$3,true)`, [id, fullName, email]);
      await c.query(
        `insert into account (id, "accountId", "providerId", "userId", password, "updatedAt") values ($1,$2,'credential',$2,$3,now())`,
        [randomUUID(), id, await hashPassword(pw)]);
      await c.query(`insert into profiles (user_id, full_name) values ($1,$2)`, [id, fullName]);
      await c.query(`insert into user_roles (user_id, role_id, region_id) values ($1,$2,$3)`, [id, roleId.get(role), regionId]);
      creds.push({ portal, role: fullName, scope, email, password: pw });
      return id;
    }

    await create(DEMO_LOGIN.accountsManager, "Accounts Manager (Head Office)", "accounts_manager", null, "Accounts", "All regions");
    const accountsUser = await create(DEMO_LOGIN.accountsOfficer, "Accounts Officer (Head Office)", "accounts_officer", null, "Accounts", "All regions");

    for (const r of regions) {
      for (const d of TEAM) {
        for (let i = 1; i <= d.count; i++) {
          const suffix = d.count > 1 ? ` ${i}` : "";
          const email = regionalEmail(r.code, d.count > 1 ? `${d.slug}-${i}` : d.slug);
          const portal = ["branch_manager", "branch_admin", "qaqc_engineer", "hse_officer", "training_coordinator"].includes(d.role) ? "Regional" : "Employee (mobile)";
          const uid = await create(email, `${d.title}${suffix} · ${r.code}`, d.role, r.id, portal, r.name);
          const { rows } = await c.query(
            `insert into employees (full_name, designation_id, department_id, region_id, branch_id, email, user_id, is_sample, reporting_manager_id)
             select $1, des.id, des.department_id, $2, b.id, $3, $4, true, $5
               from designations des, branches b where des.name = $6 and b.region_id = $2 and b.name = $7
             returning id`,
            [`${d.title}${suffix} · ${r.code}`, r.id, email, uid, d.slug === "branch-manager" ? null : managers.get(r.id) ?? null, d.title, HQ_CITY[r.code]]);
          if (d.slug === "branch-manager") managers.set(r.id, rows[0].id);
        }
      }
    }

    // ---- demo client company, its login (no role: clients are identified by client_contacts) and RFQs in different states
    {
      const pw = password();
      const clientId = (await c.query(
        `insert into clients (name, cr_number, vat_number, address, city, is_sample)
         values ('Gulf Process Industries (demo)', '1010000000', '300000000000003', 'Industrial Area, Jubail', 'Jubail', true) returning id`)).rows[0].id;
      const uid = randomUUID();
      await c.query(`insert into "user" (id, name, email, "emailVerified") values ($1,$2,$3,true)`, [uid, "Client Contact (demo)", DEMO_LOGIN.client]);
      await c.query(
        `insert into account (id, "accountId", "providerId", "userId", password, "updatedAt") values ($1,$2,'credential',$2,$3,now())`,
        [randomUUID(), uid, await hashPassword(pw)]);
      await c.query(`insert into profiles (user_id, full_name) values ($1,$2)`, [uid, "Client Contact (demo)"]);
      await c.query(
        `insert into client_contacts (client_id, user_id, full_name, email, job_title, is_primary) values ($1,$2,'Client Contact (demo)',$3,'Maintenance Planner',true)`,
        [clientId, uid, DEMO_LOGIN.client]);
      creds.push({ portal: "Client portal", role: "Client contact · Gulf Process Industries (demo)", scope: "Client", email: DEMO_LOGIN.client, password: pw });

      const east = regions[0];
      const eastManager = managers.get(east.id);
      const sample: { title: string; desc: string; site: string; services: string[]; status: string }[] = [
        { title: "Thickness survey of storage tank T-101", desc: "Ultrasonic thickness measurement of shell courses and roof plates ahead of the turnaround.", site: "Jubail Industrial Area", services: ["NDT-002", "NDT-019"], status: "submitted" },
        { title: "PAUT of pipeline spool welds", desc: "Phased array inspection of 24 butt welds on the new feed line, with TOFD where access allows.", site: "Jubail Industrial Area", services: ["NDT-003", "NDT-004"], status: "under_review" },
        { title: "Annual calibration of plant pressure gauges", desc: "On-site calibration of about 120 pressure gauges and 15 transmitters, certificates required.", site: "Jubail Industrial Area", services: ["CAL-001", "CAL-003"], status: "assigned" },
      ];
      let n = 0;
      for (const r of sample) {
        const rfq = (await c.query(
          `insert into rfqs (client_id, submitted_by, title, description, site_location, required_by) values ($1,$2,$3,$4,$5, current_date + $6::int) returning id`,
          [clientId, uid, r.title, r.desc, r.site, 21 + n * 7])).rows[0].id;
        n++;
        for (const code of r.services) await c.query(`insert into rfq_services (rfq_id, service_code) values ($1,$2)`, [rfq, code]);
        if (r.status !== "submitted") await c.query(`update rfqs set status = 'under_review' where id = $1`, [rfq]);
        if (r.status === "assigned") {
          await c.query(`update rfqs set status = 'assigned', assigned_region_id = $2, assigned_manager_id = $3 where id = $1`, [rfq, east.id, eastManager]);
          await c.query(`update clients set region_id = $2 where id = $1 and region_id is null`, [clientId, east.id]);
        }
      }
      const mgrUser = (await c.query(`select user_id from employees where id = $1`, [eastManager])).rows[0].user_id as string;
      const adminUser = (await c.query(`select id from "user" where email = $1`, [need("SEED_ADMIN_EMAIL").toLowerCase()])).rows[0].id as string;
      await seedCommercial(c, { clientId, clientUser: uid, regionId: east.id, regionCode: east.code, managerEmp: eastManager!, managerUser: mgrUser, adminUser, accountsUser }, process.env.FILE_STORAGE_DIR ?? "./.local/files");
      const eq = await seedDemoEquipment(c, { adminUser });
      console.log("Demo equipment per region:", JSON.stringify(eq));
      await seedDemoCrews(c, process.env.FILE_STORAGE_DIR ?? "./.local/files");
    }
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }

  // Credentials file (gitignored). The real Super Admin is listed first.
  const admin = { email: need("SEED_ADMIN_EMAIL"), password: need("SEED_ADMIN_PASSWORD") };
  const base = process.env.APP_BASE_URL ?? "http://localhost:3000";
  const lines = [
    "# OAGITECH ERP: login credentials (LOCAL DEV / DEMO ONLY)",
    "",
    `Sign in at ${base}/login. This file is gitignored; do not share it or reuse these passwords anywhere real.`,
    process.env.REQUIRE_2FA === "false"
      ? "Two-factor authentication is currently OFF (REQUIRE_2FA=false), so username + password is enough."
      : "Two-factor authentication is ON for Super Admin and Accounts: you will be asked to set it up at first sign-in.",
    "Type the username on its own (e.g. admin, client, regional1); the login box adds the rest. Full e-mail addresses also work.",
    "regionalN is the Branch Manager of region N; the rest of that team is regionalN.<role>. Remove all demo accounts with `npm run db:demo:remove`.",
    "",
    "## Head Office",
    "",
    "| Portal | Role | Scope | Username | Password |",
    "|---|---|---|---|---|",
    `| Super Admin | System Administrator | All regions | ${loginName(admin.email)} | ${admin.password} |`,
    ...creds.filter((x) => x.portal === "Accounts").map((x) => `| ${x.portal} | ${x.role} | ${x.scope} | ${loginName(x.email)} | ${x.password} |`),
  ];
  for (const region of [...new Set(creds.filter((x) => x.portal !== "Accounts").map((x) => x.scope))]) {
    lines.push("", `## ${region}`, "", "| Portal | Role | Username | Password |", "|---|---|---|---|");
    for (const x of creds.filter((y) => y.scope === region)) lines.push(`| ${x.portal} | ${x.role} | ${loginName(x.email)} | ${x.password} |`);
  }
  mkdirSync(".local", { recursive: true });
  writeFileSync(".local/LOGIN-CREDENTIALS.md", lines.join("\n") + "\n", "utf8");
  console.log(`Created ${creds.length} demo accounts. Credentials: .local/LOGIN-CREDENTIALS.md`);
}

main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
