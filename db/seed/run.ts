// Idempotent reference seed (safe to run repeatedly, safe in production). Runs as app_owner.
//   regions + cities + head office, permissions, roles, role matrix, company settings, first Super Admin.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { hashPassword } from "better-auth/crypto";
import { loadEnv, need } from "../env";
import { HEAD_OFFICE, REGIONS, DEFAULT_SETTINGS } from "./data/org";
import { PERMISSIONS, ROLES, allPermissionKeys, validateRbac } from "./data/rbac";
import { DEPARTMENTS, DESIGNATIONS } from "./data/people";
import { CATEGORIES, NEEDS_CALIBRATION, NEEDS_INSPECTION, QUANTITY_TRACKED } from "./data/equipment";
import { readFileSync } from "node:fs";
import { parseCsv, stripBom } from "./csv";

loadEnv();

export async function seed(connectionString = need("DATABASE_OWNER_URL")) {
  validateRbac();
  const c = new pg.Client({ connectionString });
  await c.connect();
  try {
    await c.query("begin");

    // Regions and branches (cities)
    for (const r of REGIONS) {
      const { rows } = await c.query(
        `insert into regions (code, short_code, name, sort_order) values ($1,$2,$3,$4)
         on conflict (code) do update set name = excluded.name, short_code = excluded.short_code, sort_order = excluded.sort_order
         returning id`,
        [r.code, r.short_code, r.name, r.sort_order],
      );
      for (const city of r.cities) {
        await c.query(
          `insert into branches (region_id, name) values ($1,$2)
           on conflict (region_id, name) where region_id is not null do nothing`,
          [rows[0].id, city],
        );
      }
    }
    await c.query(
      `insert into branches (region_id, name, is_head_office) values (null, $1, true)
       on conflict (name) where region_id is null do nothing`,
      [HEAD_OFFICE.name],
    );

    // Permissions (remember which are new, so existing roles can receive them without touching admin edits)
    const newPermissionKeys = new Set<string>();
    for (const [module, list] of Object.entries(PERMISSIONS)) {
      for (const [key, description] of list) {
        const { rows } = await c.query(
          `insert into permissions (key, module, description) values ($1,$2,$3)
           on conflict (key) do update set module = excluded.module, description = excluded.description
           returning (xmax = 0) as inserted`,
          [key, module, description],
        );
        if (rows[0].inserted) newPermissionKeys.add(key);
      }
    }

    // Roles and the role/permission matrix. The matrix is editable in the app (Super Admin), so the seed never
    // overwrites it: a role's permissions are written only when the role is created, and permissions that are
    // NEW to the catalogue are added to the roles that define them.
    const allKeys = allPermissionKeys();
    for (const role of ROLES) {
      const existed = (await c.query(`select 1 from roles where key = $1`, [role.key])).rowCount! > 0;
      const { rows } = await c.query(
        `insert into roles (key, name, description, scope_type, requires_2fa) values ($1,$2,$3,$4,$5)
         on conflict (key) do update set name = excluded.name, description = excluded.description,
           scope_type = excluded.scope_type, requires_2fa = excluded.requires_2fa
         returning id`,
        [role.key, role.name, role.description, role.scope, !!role.requires2fa],
      );
      const roleId = rows[0].id;
      const wanted = role.perms === "*" ? allKeys : role.perms;
      const grant = existed ? [...newPermissionKeys].filter((k) => wanted.includes(k)) : wanted;
      if (grant.length) {
        await c.query(
          `insert into role_permissions (role_id, permission_id)
           select $1, id from permissions where key = any($2) on conflict do nothing`,
          [roleId, grant],
        );
      }
    }

    // Departments, designations and authorised headcount (quota rows are created once; edits in the app are kept)
    for (const d of DEPARTMENTS) {
      await c.query(
        `insert into departments (code, name, sort_order) values ($1,$2,$3)
         on conflict (name) do update set code = excluded.code, sort_order = excluded.sort_order`,
        [d.code, d.name, d.sort]);
    }
    let order = 0;
    for (const d of DESIGNATIONS) {
      await c.query(
        `insert into designations (name, department_id, role_id, sort_order)
         select $1, dep.id, r.id, $4 from departments dep, roles r where dep.name = $2 and r.key = $3
         on conflict (name) do update set department_id = excluded.department_id, role_id = excluded.role_id, sort_order = excluded.sort_order`,
        [d.name, d.department, d.role, order++]);
      await c.query(
        `insert into region_positions (region_id, designation_id, authorised_qty)
         select rg.id, des.id, $2 from regions rg, designations des where des.name = $1
         on conflict do nothing`,
        [d.name, d.qty]);
    }

    // Equipment catalogue: 12 categories, 86 types. Flags are only written when a type is first created, so edits survive re-seeding.
    {
      let co = 0;
      for (const cat of CATEGORIES) {
        const { rows } = await c.query(
          `insert into equipment_categories (code, name, department_id, sort_order)
           values ($1, $2, (select id from departments where code = $1), $3)
           on conflict (code) do update set name = excluded.name, department_id = excluded.department_id, sort_order = excluded.sort_order returning id`,
          [cat.code, cat.name, co++]);
        let to = 0;
        for (const name of cat.types) {
          await c.query(
            `insert into equipment_types (category_id, name, requires_calibration, requires_inspection, tracking_mode, sort_order)
             values ($1,$2,$3,$4,$5,$6) on conflict (category_id, name) do update set sort_order = excluded.sort_order`,
            [rows[0].id, name, NEEDS_CALIBRATION.has(name), NEEDS_INSPECTION.has(name), QUANTITY_TRACKED.has(name) ? "quantity" : "serialized", to++]);
        }
      }
    }

    // Service catalogue (563 coded services from docs/service-catalog.csv). Codes are immutable identifiers.
    {
      const [header, ...data] = parseCsv(stripBom(readFileSync("docs/service-catalog.csv", "utf8")));
      const col = (n: string) => header.indexOf(n);
      const prefixes = new Map<string, { name: string; unit: string }>();
      for (const row of data) {
        const code = row[col("code")];
        if (!prefixes.has(code.slice(0, 3))) prefixes.set(code.slice(0, 3), { name: row[col("service_family")], unit: row[col("delivery_unit")] });
      }
      let fo = 0;
      for (const [prefix, f] of prefixes) {
        await c.query(
          `insert into service_families (prefix, name, delivery_unit, sort_order) values ($1,$2,$3,$4)
           on conflict (prefix) do update set name = excluded.name, delivery_unit = excluded.delivery_unit, sort_order = excluded.sort_order`,
          [prefix, f.name, f.unit, fo++]);
      }
      let so = 0;
      for (const row of data) {
        const code = row[col("code")];
        await c.query(
          `insert into services (code, family, category, name, delivery_unit, code_origin, sort_order) values ($1,$2,$3,$4,$5,$6,$7)
           on conflict (code) do update set category = excluded.category, name = excluded.name, delivery_unit = excluded.delivery_unit,
             code_origin = excluded.code_origin, sort_order = excluded.sort_order`,
          [code, code.slice(0, 3), row[col("category")], row[col("service_name")], row[col("delivery_unit")], row[col("code_origin")], so++]);
      }
    }

    // Company settings (only inserted if absent, so administrator edits are never overwritten)
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      await c.query(
        `insert into settings (key, region_id, value) values ($1, null, $2::jsonb)
         on conflict (key, coalesce(region_id, '00000000-0000-0000-0000-000000000000'::uuid)) do nothing`,
        [key, JSON.stringify(value)],
      );
    }

    // First Super Admin (only if no Super Admin exists yet)
    const existing = await c.query(
      `select 1 from user_roles ur join roles r on r.id = ur.role_id where r.key = 'super_admin' limit 1`,
    );
    if (!existing.rowCount) {
      const email = need("SEED_ADMIN_EMAIL").toLowerCase();
      const name = process.env.SEED_ADMIN_NAME || "System Administrator";
      const id = randomUUID();
      const hash = await hashPassword(need("SEED_ADMIN_PASSWORD"));
      await c.query(`insert into "user" (id, name, email, "emailVerified") values ($1,$2,$3,true)`, [id, name, email]);
      await c.query(
        `insert into account (id, "accountId", "providerId", "userId", password, "updatedAt")
         values ($1,$2,'credential',$2,$3,now())`,
        [randomUUID(), id, hash],
      );
      await c.query(`insert into profiles (user_id, full_name) values ($1,$2)`, [id, name]);
      await c.query(`insert into user_roles (user_id, role_id) select $1, id from roles where key = 'super_admin'`, [id]);
      console.log(`Created first Super Admin: ${email} (2FA setup is required at first sign-in)`);
    }

    await c.query("commit");
    console.log("Seed complete.");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }
}

if (process.argv[1] && process.argv[1].split("\\").join("/").endsWith("db/seed/run.ts")) {
  seed().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
