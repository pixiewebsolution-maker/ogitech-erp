# OAGITECH ERP: project handover

**Read this first on a new computer.** It covers what the project is, how to run it and sign in, what is built, what is left,
and the rules to keep. If you use an AI assistant, start with: *"Read HANDOVER.md before doing anything."*

Last updated: 1 December 2026. The setup in section 2 was tested that day from a fresh clone on Windows 11 with Node 25.9 and
npm 11.12: all 80 database tests, the typecheck, the service catalogue check and the production build passed, and one account
of each portal type signed in. macOS and Linux have not been tried (the lockfile includes their database binaries).

> **This file contains demo passwords.** They are for local demo accounts only. Keep the repository private, and follow
> section 9 before putting the app on any server.

## Contents

1. [What this project is](#1-what-this-project-is)
2. [Set up a new computer](#2-set-up-a-new-computer)
3. [How to sign in](#3-how-to-sign-in)
4. [Running it day to day, and fixing problems](#4-running-it-day-to-day-and-fixing-problems)
5. [What has been done](#5-what-has-been-done)
6. [What still needs to be done](#6-what-still-needs-to-be-done)
7. [Decisions waiting for an answer](#7-decisions-waiting-for-an-answer)
8. [How it is built, and rules to keep](#8-how-it-is-built-and-rules-to-keep)
9. [Before going live](#9-before-going-live)
10. [Where to find things](#10-where-to-find-things)

---

## 1. What this project is

One ERP for **OAGI TECH** (Yanbu, Saudi Arabia; affiliate of Radwa Gulf Group of Companies), an inspection, testing,
calibration, training and underwater-services company. It follows each job from the client's request to the paid invoice:

```
Client RFQ -> Head Office review -> region prices it -> Head Office issues quotation -> client accepts
  -> project created -> crew and tasks -> checklist and photos on site -> report -> QA/QC approval
  -> report released to client -> completion verified -> invoice -> payment and receipt
```

- **Head Office (Yanbu)** is not a region. It has the Super Admin and the Accounts team.
- **Five regions**, each with 14 authorised staff (70 in total). Head Office staff are extra.

| Code | Region | Demo login for its Branch Manager |
|---|---|---|
| REG-001 | Eastern | `regional1` |
| REG-002 | Western | `regional2` |
| REG-003 | Northern | `regional3` |
| REG-004 | Southern | `regional4` |
| REG-005 | Central | `regional5` |

- **563 services**, each with a code such as `NDT-003`. The service code is also the project's code name:
  `{SERVICE_CODE}-{R#}-{YY}-{NNNN}`, for example `NDT-003-R1-26-0001`. This format is confirmed.
- Currency is SAR, VAT is 15%, and the interface is in English.

Current stage: local development. There is no record in this project of it being deployed to a server yet.

---

## 2. Set up a new computer

You need:
- **Git**, signed in to a GitHub account that can open the private repository.
- **Node.js** with npm. Tested with Node 25.9. The server plan uses Node 22, which was not tested here.
- Docker and a separate PostgreSQL install are **not** needed. PostgreSQL comes with `npm ci`.

### Step 1: Get the code

```bash
git clone https://github.com/syedfarhanpn/oagitech-erp-frondend.git oagitech
cd oagitech
npm ci
```

The repository name says "frondend", but it contains the whole app: screens, server code and database.

### Step 2: Create `.env`

`.env` is never stored in Git, so each computer needs its own:

```bash
cp .env.example .env
```

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Then edit `.env`:

| Setting | Change it to |
|---|---|
| `DB_PORT` | `54329` |
| `DATABASE_SUPER_URL`, `DATABASE_OWNER_URL`, `DATABASE_URL` | Change `5432` to `54329` in all three |
| `BETTER_AUTH_SECRET` | The secret you just generated |
| `SEED_ADMIN_PASSWORD` | `oag2026` |
| `REQUIRE_2FA` | `false` |
| `DEMO_PASSWORD` | `oag2026` (remove the `# ` at the start of the line) |

Leave the rest as it is. On your own computer, the `change-me-...` database passwords can stay. If you do change one, change it
in the matching `DATABASE_..._URL` too, and do it **before** step 3.

`BETTER_AUTH_URL` and `APP_BASE_URL` must match the address you open in the browser. The default is `http://localhost:3000`.

### Step 3: Start the database

Leave this running in its own terminal:

```bash
npm run dev:db
```

Wait for `PostgreSQL ready on port 54329`. Its data is stored in `.local/pgdata`.

### Step 4: Create the tables and data (first time only)

In a second terminal, run these in order:

```bash
npm run db:bootstrap
npm run db:migrate
npm run db:seed
npm run db:demo
```

| Command | What it does |
|---|---|
| `db:bootstrap` | Creates the database and its two roles |
| `db:migrate` | Creates the tables, security policies and triggers (18 migrations) |
| `db:seed` | Adds regions, roles, services and equipment types, and creates the `admin` account |
| `db:demo` | Adds 73 demo accounts and sample data, and writes `.local/LOGIN-CREDENTIALS.md` |

### Step 5: Start the app

```bash
npm run dev
```

Open http://localhost:3000/login.

### What does not come with Git

| Not in Git | What to do |
|---|---|
| `.env` | Create it as in step 2 |
| Database (`.local/pgdata`) | Steps 3 and 4 build a **new** one. Records entered on the old computer do not come across |
| Uploaded files (`.local/files`) | Same: `db:demo` creates sample files only |
| `.local/LOGIN-CREDENTIALS.md` | `db:demo` writes it again |
| AI assistant memory and chat history | The important parts are in this file |

If you need the old computer's records, stop the app and database there, then copy **both** `.env` and the whole `.local` folder
to a computer with the same operating system and the same installed packages. Keep a backup, and do this **instead of** step 4.
This copy method has not been tested. Never put either one in Git.

---

## 3. How to sign in

Open `/login` and type **only the username**. Every account below uses the password **`oag2026`**, as long as `.env` was set up as
in section 2. Two-factor login is off locally (`REQUIRE_2FA=false`).

| Portal | Who | Username | Opens |
|---|---|---|---|
| Super Admin | System Administrator | `admin` | `/admin` |
| Accounts | Accounts Manager | `accounts` | `/accounts` |
| Accounts | Accounts Officer | `accounts.officer` | `/accounts` |
| Client | Gulf Process Industries (demo) | `client` | `/client` |
| Regional | Branch Managers, regions 1 to 5 | `regional1` to `regional5` | `/r/REG-001` to `/r/REG-005` |
| Regional or employee | Everyone else in a region | `regionalN.<role>` | See below |

Replace `N` with the region number (1 to 5):

| Opens the regional portal (`/r/REG-00N`) | Opens the employee phone portal (`/me`) |
|---|---|
| `regionalN.branch-administrator` | `regionalN.ndt-technician` |
| `regionalN.training-coordinator` | `regionalN.calibration-technician` |
| `regionalN.qaqc-engineer` | `regionalN.ndt-helper` |
| `regionalN.hse-officer` | `regionalN.calibration-helper` |
| | `regionalN.underwater-ndt-inspector-1` and `-2` |
| | `regionalN.equipment-tools-ppe-inspector` |
| | `regionalN.lifting-equipment-inspector` |
| | `regionalN.diving-supervisor` |

Good to know:

- **How usernames work:** sign-in needs a full email address, so the login page adds `@oagitech.local` to a bare username
  (`admin` becomes `admin@oagitech.local`). Full email addresses also work. The domain is set in **two** places that must
  match: `src/app/login/login-form.tsx` and `db/seed/demo-accounts.ts`.
- **Password length:** `oag2026` works only because the scripts save it straight to the database. Passwords changed in the app
  need at least 12 characters.
- **Changing the admin password:** editing `SEED_ADMIN_PASSWORD` after the first seed does **not** change the existing
  admin's password. Use Account > Security in the app. After that, the password listed for `admin` in
  `.local/LOGIN-CREDENTIALS.md` may be wrong, because that file copies it from `.env`.
- Older logins such as `reg001.branch-manager@demo.oagitech.local` no longer exist.

---

## 4. Running it day to day, and fixing problems

Each time, start the database first (`npm run dev:db`), then the app (`npm run dev`) in a second terminal. After pulling new code,
run `npm ci` and `npm run db:migrate`.

| Command | Use |
|---|---|
| `npm run db:test` | 80 database and security tests. Needs the database running and seeded. It adds temporary test records and then cleans them up, so use it only on a development database |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Production build. Stop `npm run dev` first |
| `npm run catalog:check` | Checks the 563-service catalogue |
| `npm run db:demo` | **Deletes and recreates** all demo accounts and sample data, including work done under the demo client |
| `npm run db:demo:remove` | Deletes the demo accounts and sample data. Keeps `admin` |

Both demo commands delete accounts by username pattern: `accounts`, `accounts.officer`, `client` and anything starting with
`regional`, all `@oagitech.local`, plus every old `@demo.oagitech.local` address. **Never give a real person one of those
addresses.** `db:demo` refuses to run when `NODE_ENV=production`, but `db:demo:remove` has no such check.

| Problem | Cause and fix |
|---|---|
| Blank page, or it loads forever | The database is probably not running. Run `npm run dev:db` and wait for the ready message |
| Sign-in is refused although the password is right | `BETTER_AUTH_URL` may not match the browser address (the server replies `Invalid origin`, but the page only says the username or password is incorrect). Fix both URLs in `.env` and check sign-in again; restart the app if it still fails |
| Port 3000 is in use | Another project is using it. Choose a free port, such as 3001: set both URLs in `.env` to it, then run `npm run dev -- -p 3001` |
| "not properly shut down; automatic recovery" in the database log | Normal after the computer or terminal closes suddenly. Wait for the ready message |
| "Element type is invalid" or "x is not a function" after a code change | The development cache can go stale after adding an export to a `"use client"` file. Restart `npm run dev`; `npm run build` is the reliable check |

Ports on the **old** computer: this app was last on 3001, because another project was using 3000. Its `.env` was set to 3001. A new
computer can use 3000. `.claude/launch.json` also has an optional Windows setup for port 3002 that sets both URLs itself.

---

## 5. What has been done

Everything here is in the code. [docs/PLAN.md](docs/PLAN.md) section 7 has the full history. The database rules are covered by the
80 tests; there are no automated browser tests.

| Area | What works |
|---|---|
| **Foundation** | Portals for Super Admin, regions, Accounts, employees and clients; sign-in with optional two-factor; roles and permissions; region isolation enforced by the database; audit log; server deployment, backup and restore scripts (written, but no record of them being run on a server) |
| **People** | Regions and cities, departments and job titles, headcount limits, employee records with photos, certificates, skills and private documents, region transfers, attendance, user accounts, editable permissions |
| **Equipment** | 12 categories and 87 types; a register per region; certificates that set due dates; maintenance; QR labels and scan page; project bookings that cannot overlap; transfers between regions; utilisation reports |
| **RFQs and quotations** | RFQ form with service picker and attachments; Head Office review and assignment; pricing by the Branch Manager; Head Office approval; client accepts or rejects; project created automatically on acceptance |
| **Client portal** | Dashboard, RFQs, quotations, projects, service requests, reports and certificates, invoices and payment notices, history, schedule, search, notifications, company profile. "Make a payment" sends Accounts a notice; it is **not** online payment |
| **Projects and crews** | Project status and dates, crews, availability board, protection against double-booking (a manager can override with a recorded reason), tasks accepted, started and completed on a phone |
| **Checklists and evidence** | Versioned templates, phone checklist, pass/fail worked out by the database, photo evidence. **The only checklist is a placeholder sample** |
| **Reports** | Report from a completed task, fixed copy saved on submission, QA/QC approval or return, release to the client, print or save as PDF from the browser |
| **Accounts (first version)** | Invoice requests, invoices, payments, numbered receipts, client payment notices, totals by region. Only Head Office can create invoices |

### Latest changes (November 2026)

- **Book a Service** replaced Quick Actions on the client dashboard. Each of its eight cards opens `/client/rfqs/new` with the
  service list already filtered:

  | Card | Filter |
  |---|---|
  | Equipment & Tools Inspection | `family=SIN` |
  | PPE Inspection | `family=PPE` |
  | NDT Services (Civil & Mechanical) | `family=NDT` |
  | Calibration Services | `family=CAL` |
  | Pressure Test Services | `family=PRT` |
  | Underwater & Marine Services | `family=UWI` |
  | Lifting Equipment Inspection | `family=SIN&q=lifting` |
  | Software Development & IT Services | `family=SWD` |

- **Simple usernames** (`admin`, `client`, `regional1` and so on) replaced the long demo email addresses.

---

## 6. What still needs to be done

None of this is built unless the line says otherwise. The order is a suggestion, not an agreed schedule.

### Needed to finish the main workflow
- [ ] **Real inspection checklists.** The client will supply them. Enter them through the template manager and have QA/QC
      approve them. **Never invent acceptance limits.**
- [ ] Supervisor check before QA/QC review, and corrective actions.
- [ ] Generated PDF reports, and a public link to check that a report is genuine. Today reports are only printed from the browser.
- [ ] Block staff from jobs they are not certified for. This needs a list of which certificates each service requires. Today,
      lapsing certificates are only shown when choosing crew.
- [ ] Leave requests, and approved work in another region.
- [ ] Choose which services each region offers.

### New modules
- [ ] **Training:** courses, sessions, students, attendance and certificates. Permissions and the Training Coordinator role
      exist, but there are no tables or screens.
- [ ] **HSE:** inspections, incidents and compliance. Permissions and the HSE Officer role exist, but there are no tables or screens.

### Accounts and management
- [ ] Review the rest of the Accounts plan (PLAN phase 7), including tax profiles and consolidated statements.
- [ ] Finish the Super Admin command centre (PLAN phase 8), including consolidated reports and CSV/PDF export. A company
      overview already exists.
- [ ] ZATCA e-invoicing, if needed (see section 7).

### Technical work
- [ ] Email for password resets and notifications. Notifications currently appear only inside the app.
- [ ] Live notifications, offline photo uploads, image resizing and an installable phone app.
- [ ] Automated browser tests for the main workflow, an ESLint setup (the package is installed but has no config) and automatic
      checks on GitHub.
- [ ] Review the `npm audit` findings: on 1 December 2026, `npm audit --omit=dev` reported 4 moderate issues, and the output
      named `drizzle-kit`. Do not run `npm audit fix --force` without testing, because it can make breaking changes.
- [ ] Set explicit sign-in rate limits and test them. The app has no settings of its own, so it relies on Better Auth's defaults.
- [ ] Remove `drizzle-orm` and `drizzle-kit` if they really are unused. Nothing in `src` or `db` mentions Drizzle.
- [ ] Deploy to the Ubuntu test server, then rehearse a backup and restore (see section 9).

### Design and content
- [ ] **Replace low-resolution images with originals**, keeping the same file names. The eight pictures in
      `public/client/services/` were cut from a small screenshot (about 50 to 60 pixels each, then enlarged), so they look soft.
      `public/brand/logo.png` and `public/client/hero.jpg` are also cut from a mockup. Check that the company has the right to use
      every image.
- [ ] Decide whether the **NDT (Civil & Mechanical)** card should include civil testing. It shows only the `NDT` family, not `CIV`.
- [ ] Decide whether Book a Service needs the old Download Reports and Make a Payment shortcuts. Both pages are still available
      elsewhere in the portal.

---

## 7. Decisions waiting for an answer

Do not guess these. Ask the project owner, OAGITECH, or its QA team. PLAN section 10 has more detail.

1. **297 proposed service codes** (SIN, PPE, TRN, WQA, AIM) need approval. A project's code cannot change once it is created.
   The other 266 come from the company's PDFs.
2. **Calibration and inspection settings for the 87 equipment types** are proposed defaults. QA should review them in
   Admin > Equipment > Catalogue.
3. Who does **civil testing**, **pressure testing** and **software/IT** work? The 14-person teams have no matching job title.
4. Is **ZATCA** e-invoicing needed at launch or later?
5. Is **Arabic (right-to-left)** needed?
6. How many **Head Office Accounts staff** are there, and who are they?
7. Should company-profile services that have no code, such as safety audits, be added?
8. The **organisation-chart screenshots** were never found. Could they change the structure?
9. Which **domain** will the test server use, and who will provide server access?

---

## 8. How it is built, and rules to keep

**Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, PostgreSQL and Better Auth. Database queries are plain
SQL through the `pg` package. Uploaded files are saved on disk.

> **PLAN.md mixes the original plan with what was built.** It mentions Drizzle, pg-boss, live notifications (SSE), React PDF,
> Recharts and other items that may not exist. Trust the code and this file first. Its phase numbers can also differ from
> the "Phase 1, 2, 3" labels used in past chats.

1. **No Docker, Supabase, Prisma or separate backend.** The owner ruled out Docker, and the rest is settled. Do not bring them back.
2. **The database enforces security**, using row-level security (RLS) and triggers. Hiding a button is not security. The app
   connects as `app_user`, which must never bypass RLS. Only migrations, seed scripts and backups use `app_owner`.
3. **App queries on business data go through `withUser(userId, fn)`** in `src/lib/db.ts`. This is how the database knows who is asking.
4. **Never edit a migration that has already been applied.** Add a new numbered file in `db/migrations`, and add tests for any
   new access rule.
5. **A staff role with no region has access to every region.** Leave the region empty only for true Head Office roles.
6. **Clients have no staff role.** They are identified by `client_contacts`.
7. **A region can read only its own row in `regions`.** To show another region's name, use saved values or
   `app.region_directory()`, not an inner join. This has caused bugs twice.
8. **Approved reports cannot be edited, and issued invoices are protected from editing.** Keep those database rules.
9. **Do not invent business data:** no made-up customers, figures, equipment or acceptance limits. Sample records must use
   `is_sample`. Do not use the real company name shown in the original design mockup as sample data.
10. **Keep the client portal's approved look.** On desktop it is deliberately drawn at 80% (`zoom: 0.8` in
    `src/components/client/client-shell.tsx`) and fills the full width. Phones are not scaled. A 66px card therefore measures
    about 53px on desktop. This is not a bug.
11. **Next.js 16 uses `src/proxy.ts`**, not `middleware.ts`.
12. **Never commit** `.env`, `.local`, database files or real passwords.

---

## 9. Before going live

Follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). The target is Ubuntu 24.04 with PostgreSQL 16, Node 22, systemd and Caddy,
without Docker. The files in `deploy/` have not been confirmed on a real server. **The local settings in this file are not safe
for a server.**

- [ ] Start with a **new, empty database**. Do not copy the local one or run `db:demo`. Leave `DEMO_PASSWORD` unset.
- [ ] Never use `oag2026` or the older shared demo password. Set a long, unique `SEED_ADMIN_PASSWORD` **before** the first seed,
      because the seed script does not check its length.
- [ ] Generate new database passwords and a new `BETTER_AUTH_SECRET`. Never reuse the local ones.
- [ ] Set `REQUIRE_2FA=true`, and set up two-factor login for Super Admin and Accounts.
- [ ] Use a real admin email address, and decide whether bare usernames should still get `@oagitech.local` added.
- [ ] Set `BETTER_AUTH_URL` and `APP_BASE_URL` to the real `https://` address **before printing QR labels**, because the labels
      contain it.
- [ ] Set up HTTPS (phone cameras need it), keep PostgreSQL private, store uploads outside the code folder, and check sign-in
      rate limits.
- [ ] Copy backups to a **second machine** and rehearse a restore.
- [ ] Have OAGITECH test the full workflow, from RFQ to payment, in every portal.

---

## 10. Where to find things

| Path | What is there |
|---|---|
| [README.md](README.md) | Short project summary |
| [PRODUCT.md](PRODUCT.md) | Users, purpose, brand and design principles |
| [docs/PLAN.md](docs/PLAN.md) | Original plan, design decisions and phase history |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Server setup, updates, backup and restore |
| [docs/service-catalog.csv](docs/service-catalog.csv) | All 563 services |
| `src/app/` | Pages. Portals: `(admin)`, `(region)`, `(accounts)`, `(employee)`, `(client)` |
| `src/modules/` | Features: `rfq`, `commercial` (quotations, projects and invoices), `equipment`, `employees`, `crews`, `checklists` and others |
| `src/lib/` | `db.ts` (`withUser`), `session.ts` (roles and which portal opens), `auth.ts`, `storage.ts` |
| `src/components/` | Shared interface parts; the client portal's are in `client/` |
| `db/migrations/` | Tables, security rules and triggers. **The source of truth for who can see and do what** |
| `db/seed/` | Standard data and demo data. Demo usernames are in `demo-accounts.ts` |
| `db/tests/` | The 80 database tests |
| `deploy/` | Ubuntu service, Caddy, release, backup and restore files |

Keep this file up to date: when something is finished, move it from section 6 to section 5, and change the date at the top.
