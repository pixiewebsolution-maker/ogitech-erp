# OAGITECH ERP

Regional management, employees, equipment, projects, reports and Head Office accounts for OAGI TECH.

- Plan and architecture: [docs/PLAN.md](docs/PLAN.md)
- Service catalogue (563 coded services; the service code is the project code): [docs/service-catalog.csv](docs/service-catalog.csv)
- Deploying to the Ubuntu server (no Docker): [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- Product context for design work: [PRODUCT.md](PRODUCT.md)

## Run locally (Windows, no Docker)

```bash
cp .env.example .env          # set DB_PORT=54329 and matching DATABASE_*_URL ports for local development
npm install
npm run dev:db                # PostgreSQL via embedded-postgres, data in .local/pgdata (leave running)
npm run db:bootstrap          # database + app_owner / app_user roles (once)
npm run db:migrate && npm run db:seed
npm run dev                   # http://localhost:3000
npm run db:test               # RLS / authorisation tests
npm run catalog:check         # validates docs/service-catalog.csv
```

Demo logins (one per role plus the full 14-person team in each of the five regions): `npm run db:demo` writes them to
`.local/LOGIN-CREDENTIALS.md` (gitignored); `npm run db:demo:remove` deletes them. Mandatory two-factor login is controlled by
`REQUIRE_2FA` in `.env` (currently `false` for local testing; the default is `true`).

Equipment: the catalogue (12 categories, 87 types) is seeded; no real inventory is invented. `db:demo` also fills each region with sample
equipment (flagged `is_sample`, removed by `db:demo:remove`). QR labels point to `BETTER_AUTH_URL` + `/q/<token>`, so set that to the
real address before printing labels for production. Which types need calibration or inspection is editable in Admin → Equipment → Catalogue.

The seed creates the first Super Admin from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`. Two-factor setup is required at first sign-in.

## Layout

| Path | Purpose |
|---|---|
| `db/migrations` | Forward-only SQL: schema, RLS policies, triggers. Source of truth for authorisation. |
| `db/seed` | Idempotent reference data (regions, cities, roles, permission matrix, settings). |
| `db/tests` | RLS tests: every assertion runs as the restricted `app_user`, like the app. |
| `src/lib/db.ts` | `withUser(userId, fn)`: the only way the app queries the database. |
| `src/lib/session.ts` | Auth context, role and permission checks, portal routing, 2FA enforcement. |
| `src/app/(admin)`, `(region)`, `(accounts)`, `(employee)` | The four portals. |
| `deploy` | systemd units, Caddy config, release/backup/restore scripts. |
