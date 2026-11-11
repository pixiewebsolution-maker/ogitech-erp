# OAGITECH ERP — Regional, Employee & Equipment Module
## Architecture & Implementation Plan (v1 — for approval, nothing built yet)

---

## 0. What I found before planning

| Item | Finding | Consequence |
|---|---|---|
| Project folder `Desktop/Saas/Oagitech` | **Empty** — no code, auth or DB | Greenfield. Nothing to preserve; I build the foundation but keep module boundaries clean so it can be mounted into the larger ERP later. |
| `Downloads/OAGITECH_Equipment_and_Tools_Master_List.pdf` | Found. 12 departments (EQ-01…EQ-12), **87 equipment types**. States it is "a planning list, not a verified inventory" | Seeds the **master catalog only**. No asset records are invented; regions register real assets. |
| Service-list PDFs + Company Profile (added in v1.1) | Coded lists: NDT-001…025, CIV-001…025, CAL-001…100, PRT-001…026, UWI-001…060, SWD-001…030. **Uncoded** lists: Safety Inspection equipment names (187), PPE inspection (75, numbered 1–75), training programmes and welding/asset-integrity capabilities in the Company Profile | Seed the **service catalog** (see §1A). Missing codes are *proposed* by me and flagged for your confirmation. |
| Org-structure reference screenshots | **Not found** (no organisation screenshots in Downloads/Desktop) | I rely on your written spec (5 regions × cities × 14 staff). Please share the screenshots if they hold anything the text doesn't. |
| Sibling project `Desktop/Saas/saas-crm` | Next.js 16, React 19, Tailwind 4, Prisma 7, Supabase JS | Your usual stack. I'll follow the same Next/React/Tailwind/Supabase conventions. |

### Equipment catalog extracted from the PDF (seed data)
| Code | Department | Types |
|---|---|---|
| EQ-01 | NDT Inspection | Ultrasonic Flaw Detector, Thickness Gauge, PAUT Machine, TOFD Equipment, Magnetic Particle Testing Kit, Dye Penetrant Testing Kit, Hardness Tester, PMI Analyzer |
| EQ-02 | Calibration | Pressure Calibrator, Deadweight Tester, Digital Multimeter, Multifunction Calibrator, Temperature Calibrator, Dry Block Calibrator, Torque Tester, Calibration Weights |
| EQ-03 | Equipment, Tools & PPE Inspection | Inspection Gauges, Vernier Caliper, Micrometer, Insulation Tester, Earth Tester, Load Measuring Instruments, PPE Inspection Kits |
| EQ-04 | Lifting Equipment Inspection | Load Cell, Dynamometer, Crane Test Weights, Sling Inspection Gauges, Wire Rope Gauge, Laser Distance Meter, Measuring Tape |
| EQ-05 | Underwater NDT Inspection | Underwater UT Thickness Gauge, Underwater MPI Kit, Underwater Camera, Underwater Video System, CP Potential Meter, Underwater Lighting, ROV |
| EQ-06 | Commercial Diving | Surface-Supplied Diving System, Air Compressor, Air Storage Cylinders, Diving Helmets, Umbilicals, Communication System, Diver Recovery Equipment |
| EQ-07 | Hydrostatic & Pressure Testing | Hydrotest Pump, Pressure Gauges, Digital Pressure Recorder, Test Manifold, High-Pressure Hoses, Pressure Relief Valve, Test Blinds |
| EQ-08 | QA/QC Inspection | Welding Gauge, Fillet Weld Gauge, Coating Thickness Gauge, Surface Profile Gauge, Holiday Detector, Borescope, Laser Level |
| EQ-09 | HSE & Safety | Multi-Gas Detector, Oxygen Meter, Noise Meter, Lux Meter, Heat Stress Monitor, Fire Extinguishers, First Aid Kit, Rescue Equipment |
| EQ-10 | Training & Examination | Computers, Projector, Training Simulator, Practical Training Equipment, Examination Tablets, CCTV, Biometric Attendance Device |
| EQ-11 | IT & Administration | Server, NAS Storage, Desktop Computers, Laptops, Printers, QR Code Scanners, Label Printers, Network Equipment |
| EQ-12 | General Tools | Hand Tools, Power Tools, Toolboxes, Extension Cables, Portable Lighting, Measuring Instruments |

(The PDF's column layout is merged in extraction; the mapping above follows row order. I'll re-verify it against the PDF visually before seeding.)

---

## 1. Decisions I'm making by default (tell me if any are wrong)

1. **Stack (v1.2, self-hosted on the company's own Ubuntu server):** Next.js (App Router) · React · TypeScript · Tailwind · **PostgreSQL 16** · **Drizzle ORM** for typed queries (hand-written SQL migrations hold the RLS policies, triggers and exclusion constraints) · **Better Auth** (accounts in the same database, TOTP 2FA) · **local-disk file storage** behind an adapter · **pg-boss** (job queue on Postgres, when needed) · **Caddy** (HTTPS reverse proxy) · run natively under **systemd** (no Docker, per your instruction). **No Supabase** (its self-hosted form is ~10 containers to maintain) and no Prisma. No separate custom backend: Next.js server code is the application layer, structured as a modular monolith.
2. **Region isolation is enforced in Postgres (RLS)**, not in React and not only in server code. Server actions add Zod validation and workflow rules on top.
3. **Head Office (Yanbu) is not a region.** It is a separate organisational unit with *global* scope. Yanbu city also exists inside Western Region (REG-002) as a branch city. The **70 employees are the 5×14 regional staff only**; Super Admin and Accounts staff are *additional* Head Office users (they are not in your 14-per-region table).
4. **"Admin" in the RFQ flow = Head Office Admin (Super Admin)**, who triages RFQs, reviews estimations and issues quotations. Regional Managers cannot send quotations to clients directly.
5. **Clients belong to a region** (set when the RFQ is assigned); the RFQ itself arrives centrally. A small **client portal** (RFQ submission, quotation approval, document/invoice view) is included since your workflow starts with "Client submits an RFQ".
6. **Currency SAR, VAT 15%, English UI**, built i18n-ready (Arabic/RTL can be added later). ZATCA e-invoicing (Phase 2 XML/QR) is **designed for but not built** in v1; invoices carry the fields ZATCA needs.
7. **Pressure testing (EQ-07) has no dedicated designation** in your 14-person structure. Default staffing: Equipment/Tools/PPE Inspector + NDT Technician + QA/QC. Configurable via a `service capability` mapping.
8. **Sample data is a separate, opt-in seed** with an `is_sample` flag so it can be bulk-deleted and never mixes with real records. Dashboards read only from the database.
9. **Employees' global role is derived from designation**; "Supervisor" and "Crew Leader" are *project-level* roles (assigned per crew), not global roles.

---

## 1A. Service catalog and project codes (v1.1 — new)

**Rule: every service has a unique code, and the service code is the code name of the project.**
Full machine-readable catalog: [`service-catalog.csv`](service-catalog.csv) — **563 services**, columns `code, service_family, category, service_name, delivery_unit, code_origin, source`. Open it in Excel to review; `code_origin` tells you which codes came from your PDFs and which I proposed.

| Prefix | Family | Count | Code origin |
|---|---|--:|---|
| NDT-001…025 | NDT & supplementary testing (5 method groups) | 25 | from PDF (identical in both NDT lists) |
| CIV-001…025 | Civil engineering testing | 25 | from PDF |
| CAL-001…100 | Calibration (categories A–J) | 100 | from PDF |
| PRT-001…026 | Hydrostatic / pneumatic / leak testing | 26 | from PDF |
| UWI-001…060 | Underwater & marine inspection (categories A–F) | 60 | from PDF |
| SWD-001…030 | Software development & IT | 30 | from PDF |
| **SIN-001…187** | Safety inspection equipment (12 categories: cranes, rigging, heavy plant, forklifts/MEWP, scaffolding, PPE & fall protection, pressure equipment, electrical, fire, workshop, marine, construction safety) | 187 | **proposed** (PDF has names only) |
| **PPE-001…075** | PPE inspection (6 categories) — numbers match the PDF's own 1–75 | 75 | **proposed** |
| **TRN-001…025** | Safety training programmes (from Company Profile pp. 21–22) | 25 | **proposed** |
| **WQA-001…004** | Welding quality assurance (Profile p. 15) | 4 | **proposed** |
| **AIM-001…006** | Asset integrity & lifecycle (Profile p. 16) | 6 | **proposed** |
| | **Total** | **563** | 266 from PDFs · 297 proposed |

**Project numbering (default, configurable template in Settings):**

```
{SERVICE_CODE}-{R#}-{YY}-{NNNN}        e.g.  NDT-003-R1-26-0001   (PAUT, Eastern, 2026, 1st job)
                                              UWI-004-R2-26-0007   (Underwater pipeline inspection, Western)
                                              SWD-005-HO-26-0001   (ERP development, Head Office)
```
- The sequence runs **per service code + region + year**, so `NDT-003-R1-26-0001` and `NDT-003-R5-26-0001` never collide.
- **Multi-service quotations:** a project carries one **primary service code** (it names the project). Each additional service becomes a numbered work line under the same project — `NDT-003-R1-26-0001 / L2 = NDT-009` — each with its own checklist, crew tasks and report. Alternative (your call): split every service into its own separate project. Default is the first option so the client receives one project, one invoice.
- The code is assigned when the quotation is accepted and the project is created; the RFQ and quotation keep their own numbers (`RFQ-26-0001`, `QTN-26-0001-R1`).
- The code is shown on the project header, checklists, reports, PDFs, invoices and QR verification stamps. It is immutable once the project is created.
- `SWD` projects are delivered by Head Office (`delivery_unit = head_office`), not a region. `delivery_unit` controls which org unit may own the project.

**Source data issues I found (and how I handled them):**
- The Software/IT PDF's table text is jumbled when extracted; I re-extracted in reading order and confirmed SWD-001 → SWD-030 are contiguous and in order.
- NDT-001…025 appear in two PDFs with a few differing names (e.g. "Ferrite Content Measurement" vs "… (FN)"). I used the NDT-only list (fuller names with abbreviations); codes are identical.
- Several items appear in more than one list (e.g. Full Body Safety Harness, SCBA, Commercial Diving Helmet, in both SIN and PPE). They keep separate codes because they are different service lines (equipment safety inspection vs PPE inspection) — tell me if you'd rather merge them.
- CAL-100 "Concrete Rebound Hammer" (instrument calibration) and CIV-001 "Concrete Rebound Hammer Test" are different services — kept apart.
- The catalog validator (script run on every seed) fails the build on duplicate codes, gaps, or missing categories.

**Catalog tables:** `service_families(prefix, name, delivery_unit)`, `service_categories`, `services(code UNIQUE, family, category, name, is_active, code_origin, requires_certification…)`. Services are **active/inactive per region** (`region_services`) — the PDFs say service activation depends on competence, procedures and authorization, so a region only sells what it has switched on.

---

## 2. Organisation & role model

```
OAGITECH (tenant)
├── Head Office – Yanbu          (global scope: Super Admin, Accounts)
└── Regions (5)                  (regional scope)
    ├── REG-001 Eastern  → Dammam, Khobar, Dhahran, Jubail, Al Ahsa, Qatif
    ├── REG-002 Western  → Jeddah, Makkah, Madinah, Yanbu, Taif, Tabuk
    ├── REG-003 Northern → Turaif, Arar, Rafha, Sakaka, Qurayyat, Hail
    ├── REG-004 Southern → Abha, Khamis Mushait, Jazan, Najran, Al Bahah
    └── REG-005 Central  → Riyadh, Buraydah, Unaizah, Al Kharj, Al Majma'ah
```

### Headcount structure (enforced as authorised positions)
`region_positions(region, designation, authorised_qty)` — 13 designations summing to 14 per region, 70 total. The employee screen shows **filled vs vacant** per designation, and creating a 15th Branch Manager is blocked unless a Super Admin raises the quota. Quotas are data, so "add regions/employees later" needs no code change.

| Designation | Qty | Department | Default role |
|---|--:|---|---|
| Branch Manager | 1 | Management | `branch_manager` |
| Branch Administrator | 1 | IT & Administration | `branch_admin` |
| NDT Technician | 1 | NDT Inspection | `ndt_technician` |
| Calibration Technician | 1 | Calibration | `calibration_technician` |
| Training Coordinator | 1 | Training & Examination | `training_coordinator` |
| QA/QC Engineer | 1 | QA/QC Inspection | `qaqc_engineer` |
| HSE Officer | 1 | HSE & Safety | `hse_officer` |
| NDT Helper | 1 | NDT Inspection | `field_helper` |
| Calibration Helper | 1 | Calibration | `field_helper` |
| Underwater NDT Inspector | 2 | Underwater NDT Inspection | `field_inspector` |
| Equipment, Tools & PPE Inspector | 1 | Equipment, Tools & PPE Inspection | `field_inspector` |
| Lifting Equipment Inspector | 1 | Lifting Equipment Inspection | `field_inspector` |
| Diving Supervisor | 1 | Commercial Diving | `field_inspector` (+ diving supervisor capability) |
| **Total** | **14** | | |

Additional Head Office roles: `super_admin`, `accounts_manager`, `accounts_officer`. External: `client`.

### RBAC design
- Tables: `roles`, `permissions` (`resource.action`, e.g. `rfq.assign`, `invoice.create`), `role_permissions`, `user_roles(user_id, role_id, scope_type, region_id)`.
- Scope types: **global** (Super Admin, Accounts), **region** (all managers/staff of one region), **assigned** (field staff only see projects/tasks/checklists they're a crew member of), **own** (client sees only own RFQs/projects/invoices).
- RLS policy helpers (SQL, `SECURITY DEFINER`, stable): `current_scope()`, `can_access_region(region_id)`, `has_permission('x.y', region_id)`, `is_assigned_to_project(project_id)`.
- Server actions re-check permission, then run every query inside a transaction that first sets `app.user_id` / `app.role` / `app.region_ids` (`set_config(..., true)`), so RLS policies read the caller's identity from the session. The app connects as a dedicated `app_user` role that is **not** a superuser, does **not** have `BYPASSRLS`, and does not own any table, so every policy applies to it (a test asserts this); migrations run as a separate `app_owner` role. Account provisioning and background jobs use a narrowly scoped `app_system` role.
- Permission matrix (resource × role) is a versioned seed file + a Super Admin UI to adjust it. Admin-sensitive changes are audit-logged.

Access summary:

| Capability | Super Admin | Accounts (HO) | Branch Mgr | Branch Admin | QA/QC | HSE | Technicians/Inspectors/Helpers | Training Coord. | Client |
|---|---|---|---|---|---|---|---|---|---|
| All regions | ✅ | read projects/finance | own region | own region | own region | own region | assigned only | own region | own only |
| Employees | CRUD all | – | view/monitor | CRUD own region | – | – | self | – | – |
| Equipment | all | read | own region | CRUD own region | read | HSE items | use assigned | training items | – |
| RFQ / Quotation | all, issues quotes | read approved | estimates assigned RFQs | assist | – | – | – | – | submit / approve |
| Projects & crews | all | read | create/assign | assist | read | read | assigned | – | view own |
| Checklists / evidence | read | – | review | assist | review | HSE checklists | complete & upload | training records | – |
| Report approval | – | – | review | – | **approve/reject** | – | submit | – | view issued |
| Invoices / payments | monitor | **create/manage** | **status view only** | status view | – | – | – | – | view own |

---

## 3. Database architecture (Postgres / Supabase)

Every operational row carries `region_id` (NOT NULL, FK) except global tables. Primary keys are UUIDs; human IDs (`OAG-REG001-EMP-001`, `PRJ-REG001-2026-0001`, `EQ03-REG001-000012`) come from per-region, per-year sequence tables.

### Domain map (the chain you specified, plus the supporting tables)

```
regions → branches(cities) → departments/designations → employees → users
   │                                                   └ employee_qualifications / certifications / skills / documents / attendance / leave
   ├ equipment_categories → equipment_types (87, master) → assets (per region) → asset_certificates / maintenance / transfers / reservations
   ├ clients → client_contacts
   └ rfqs → rfq_assignments → estimations → quotations(+versions) → projects
          → project_services (scope lines) → crews → crew_members → tasks
          → checklist_instances ← checklist_templates(versioned) → checklist_responses
          → evidence (files) → reports(+versions, approvals) → corrective_actions
          → invoice_requests → invoices → invoice_lines → payments → receipts
cross-cutting: audit_logs, notifications, settings, documents, sequences
```

### Tables by module (key columns only)

**Organisation & people**
- `regions(id, code REG-00x, name, is_active)`, `branches(id, region_id, name, is_head_office)` — city = branch; Head Office = branch with `is_head_office`.
- `departments`, `designations(id, name, department_id, default_role_id)`, `region_positions(region_id, designation_id, authorised_qty)`.
- `employees(id, user_id, employee_no, full_name, photo_path, designation_id, department_id, region_id, branch_id, email, mobile, joining_date, status, reporting_manager_id, qualifications jsonb…)`.
- `employee_certifications(employee_id, cert_type, level, number, issuer, issued_on, expires_on, file_id)` — e.g. ISO 9712 UT-L2, diving, IRATA. **Expiry is used to gate assignments.**
- `employee_skills`, `employee_documents`, `employee_transfers(from_region, to_region, effective_date, approved_by)`, `attendance(employee_id, date, check_in, check_out, method, geo, project_id)`, `leave_requests`.
- `profiles/user_roles` as above.

**Equipment**
- `equipment_categories(code EQ-01…12, name)`, `equipment_types(category_id, name, requires_calibration, requires_inspection, default_interval_days, tracking_mode serialized|quantity)`.
- `assets(id, asset_tag, qr_token, type_id, region_id, branch_id, name, manufacturer, model, serial_no, purchase_date, supplier, purchase_cost, custodian_employee_id, status, condition, quantity, last_inspection_on, next_inspection_due, calibration_due, photo_path)`.
  - Unique `(region_id, type_id, serial_no)`. Status enum: `available | under_calibration | under_maintenance | out_of_service | disposed`. "Assigned to project" and "under inspection" are **derived** from reservations / open tasks, not stored flags.
  - Serialized items (UT detector, calibrators) = 1 row each. Bulk items (hand tools, extension cables) can use `quantity`.
- `asset_certificates(asset_id, kind inspection|calibration, number, issued_on, expires_on, issuer, file_id)` — latest valid certificate drives due dates by trigger.
- `asset_maintenance(asset_id, type, date, cost, vendor, notes, status)`, `asset_status_history`.
- `asset_transfers(asset_id, from_region, to_region, status requested→approved→in_transit→received|rejected, requested_by, approved_by)` — **only on receipt** does `assets.region_id` change; full history retained.
- `asset_reservations(asset_id, project_id, crew_id, period tstzrange)` with `EXCLUDE USING gist (asset_id WITH =, period WITH &&)`.

**Commercial flow**
- `clients(region_id, name, cr_number, vat_number, address…)`, `client_contacts`.
- `service_categories`, `services(code NDT-001, CAL-001, UW-…, PT-…, name, category_id, requires_calibration_cert…)` seeded from the PDFs; `service_requirements(service_id, cert_type, equipment_type_id)`.
- `rfqs(id, client_id nullable until assigned, requested_services, status, received_at, assigned_region_id, assigned_manager_id)`.
- `estimations(rfq_id, region_id, manpower, equipment, travel, materials, margin, submitted_by, status)`.
- `quotations(rfq_id, version, status, subtotal, vat, total, valid_until, sent_at, client_decision)`.
- `projects(id, project_no, quotation_id, client_id, region_id, location text, lat/lng, start/end, status, supervisor_id)`, `project_services(project_id, service_id, scope_of_work, safety_instructions, client_requirements)`.

**Execution**
- `crews(project_id, name, leader_id, supervisor_id)`, `crew_members(crew_id, employee_id, project_role, responsibility, period tstzrange)` with `EXCLUDE USING gist (employee_id WITH =, period WITH &&)` → **no overlapping assignments** unless a Super Admin/Manager inserts a row in `assignment_overrides` (reason + approver, audited); the exclusion is applied through a deferrable partial approach (`WHERE override_id IS NULL`).
- `tasks(project_service_id, assignee_id, status, due_at, accepted_at, completed_at)`.
- `checklist_templates(service_id, version, status draft|approved)` → `checklist_sections` → `checklist_items(type: check | pass_fail | measurement(unit,min,max) | text | select | reading | photo_required | file_required | signature)`.
- `checklist_instances(task_id, template_version)` snapshots the template so later edits never alter historic reports. `checklist_responses(instance_id, item_id, value jsonb, result pass|fail|na, remarks, equipment_id, recorded_by, recorded_at)`.
- `evidence(id, project_id, task_id, checklist_response_id, employee_id, phase before|during|after|equipment|certificate|document|video, storage_path, mime, size, sha256, captured_at, geo)` — **every file always links project + service + employee (+ checklist item)**; NOT NULL constraints enforce it.

**Reporting & QA**
- `reports(task_id/project_service_id, version, status, data_snapshot jsonb, pdf_path, pdf_sha256, verification_token)`, `report_reviews(report_id, stage supervisor|qaqc, decision, comment, reviewer_id)`, `corrective_actions(report_id/project_id, description, owner, due, status)`.
- On approval the report snapshot becomes **immutable** (DB trigger); changes require a new version.

**Finance (Head Office only writes)**
- `invoice_requests(project_id, requested_by(manager), status, completion_verified_by)`, `invoices(invoice_no, client_id, project_id, region_id, issue_date, due_date, subtotal, vat, total, status)`, `invoice_lines`, `payments(invoice_id, amount, method, reference, received_on, recorded_by)`, `receipts(payment_id, receipt_no, pdf_path)`, `tax_profiles`.
- Write policies on these tables require `invoice.*` permissions held only by Accounts + Super Admin. Branch Managers get a **read-only view** (`project_payment_status`) exposing invoice status / paid / outstanding for their region's projects.

**Training (Training Coordinator)**
- `courses`, `course_sessions(region_id, trainer, schedule, venue)`, `students`, `enrollments`, `session_attendance`, `training_documents`, `training_certificates`.

**HSE**
- `hse_checklists`, `hse_inspections`, `hse_incidents(severity, injured, root_cause, status)`, `hse_documents`.

**Cross-cutting**
- `audit_logs(actor, action, table, record_id, region_id, before jsonb, after jsonb, at, ip)` — append-only via triggers (no UPDATE/DELETE policy).
- `notifications(user_id, type, entity, read_at)` pushed to the browser over Server-Sent Events (Postgres `LISTEN/NOTIFY`); `settings(key, scope, value)` (e.g. "calibration warning window = 30 days"); `documents/files` registry.

### Dashboard numbers are queries, not constants
Each dashboard is a Postgres view/RPC defined `SECURITY INVOKER`, so the same function returns **all-region totals for Super Admin and only own-region totals for a Branch Manager**, automatically. Definitions:
- *Equipment requiring calibration/inspection* = due date ≤ today + `settings.warning_days`; *overdue* = due date < today.
- *Overdue activities* = tasks past `due_at` ∪ overdue inspections/calibrations ∪ overdue invoices ∪ expired employee certificates.
- *Revenue* = sum of paid receipts by `invoices.region_id`; *pending payments* = invoice total − payments.

---

## 4. Workflows (state machines enforced by DB functions, each transition audit-logged and notified)

1. **RFQ:** `submitted → under_review (HO Admin) → assigned (to region + manager) → estimating → estimation_submitted → admin_review → quoted → accepted | rejected | expired → converted_to_project`
2. **Quotation:** `draft → pending_approval → sent → accepted | rejected | revised(new version) | expired`
3. **Project:** `created → planning → crew_assigned → mobilised → in_progress → work_completed → completion_verified → closed` (+ `on_hold`, `cancelled`)
4. **Task:** `assigned → accepted → in_progress → checklist_complete → report_submitted → done`
5. **Report:** `draft → submitted → supervisor_verified → qaqc_review → approved | rejected → (corrective action → revised draft) → issued`
6. **Invoice:** project `completion_verified` → manager raises `invoice_request` → Accounts review (return/approve) → invoice generated → sent to client → payment recorded → receipt generated → status `partially_paid | paid | overdue | void`.

**Availability gates at crew/equipment assignment (server + DB):**
- Employee: not on leave, not in an overlapping crew period (exclusion constraint), certification for the service valid on the job dates (warning vs hard block configurable per service), region match or approved cross-region deployment.
- Equipment: status `available`, calibration/inspection **not expired**, no overlapping reservation, belongs to the project's region (or approved transfer).
- Overrides need a reason and a manager/Super Admin approval.

---

## 5. Application structure

```
src/
  app/
    (auth)/login, reset
    (admin)/admin/…               Super Admin: overview, regions, comparison, users, roles, settings, consolidated reports
    (region)/r/[regionCode]/…     Regional workspace: dashboard, employees, equipment, clients, rfqs, projects, crews, inspections, reports, training, hse
    (accounts)/accounts/…         Head Office: approved quotes, invoice requests, invoices, payments, receipts, tax, revenue, statements
    (employee)/me/…               Mobile-first PWA: today, projects, tasks, checklist runner, uploads, notifications
    (client)/client/…             RFQ submit/track, quotation approve, invoices
    q/[token]                     QR scan resolver (requires login; shows asset if the user may see it)
    verify/[token]                Public report authenticity check (reveals status only)
  modules/<name>/{schema.ts (zod), actions.ts, queries.ts, components/}
  lib/{db (withUser tx helper), auth, session (RBAC context), pdf, qr, storage (disk adapter), jobs (pg-boss), events (LISTEN/NOTIFY→SSE), workflow}
db/{migrations (SQL), seed/(catalog|rbac|demo), tests/(rls)}
deploy/{oagitech.service, oagitech-backup.service|timer, Caddyfile, backup.sh, restore.sh, release.sh}
```

- Region workspace is one codebase parameterised by `[regionCode]`; the server verifies scope on every request. Super Admin gets a **region switcher** in the top bar.
- **UI:** sidebar + top bar, KPI cards, filterable/sortable/paginated tables (server-side), detail pages, status chips, charts (Recharts), notification bell, activity log tab on every record, confirm dialogs for destructive/irreversible actions. Restrained industrial palette (slate/steel + a safety-amber accent), no decorative gradients. Desktop-first for admin; the `/me` portal is designed at 375px first, large touch targets, camera capture via `<input type="file" accept="image/*" capture>`, resumable uploads, and an offline queue for evidence (phase 6 stretch).
- **Files:** stored on local disk outside the web root, path `{region}/{project}/{task}/{uuid}`; every download goes through a Next.js route that first reads the same RLS-protected `evidence`/`documents` row, so a user can only fetch files they may see (no public URLs); MIME + size validation server-side; SHA-256 stored; images downscaled on ingest (sharp).
- **QR:** each asset has an unguessable `qr_token`; label sheet printable (PDF). Scan → login → asset page with quick actions (check-out, report issue, record inspection).
- **PDF reports:** `@react-pdf/renderer` rendering the 19-section structure from the immutable data snapshot, embedded downscaled photos, QR verification stamp, supervisor + QA/QC sign-off block; stored in Storage.

---

## 5A. Deployment & operations (self-hosted, Ubuntu)

**No Docker (v1.3).** Everything runs natively on one Ubuntu LTS server; the runbook is [`DEPLOYMENT.md`](DEPLOYMENT.md).
```
Internet ──443──► Caddy (auto-HTTPS, security headers)
                    └─► Next.js app (Node 22, standalone build, systemd unit `oagitech`)
                          ├─► PostgreSQL 16 (apt, localhost only)
                          └─► uploaded files on local disk (/var/lib/oagitech/files, served only through authenticated routes)
```
- Only ports **80/443** (+ SSH) are open (`ufw`); Postgres is not exposed. File storage is a plain disk directory behind a storage adapter (an S3 backend can be added later without touching callers); MinIO was dropped to keep the server simple.
- **Test server sizing (initial):** 4 vCPU · 8 GB RAM · 100 GB SSD. Production later: 8 vCPU · 16 GB · 500 GB+ (evidence photos/videos dominate storage).
- **Environments:** `dev` (Windows developer machine: real PostgreSQL through `embedded-postgres`, `npm run dev:db`), `test` (their Ubuntu test server), `prod` (later, same steps, different `/etc/oagitech/oagitech.env`). Secrets live only in that env file (never in git).
- **Backups (test phase):** `deploy/backup.sh` nightly via a systemd timer — `pg_dump` + uploaded-files tarball, 14-day rotation on the server, and `deploy/restore.sh` (to be rehearsed). Before production go-live we add an **off-server copy**. Test-phase data is considered non-critical, as you said.
- **Updates:** `deploy/release.sh` = install → build → run SQL migrations (as `app_owner`) → assemble release dir → switch `current` symlink → restart → `/healthz` check; automatic code rollback if the check fails. Migrations are forward-only.
- **Monitoring:** `/healthz` endpoint (built), systemd `Restart=always`, journald logs, Postgres slow-query log. Optional later: Uptime Kuma + error tracking.
- **Email** (password reset, notifications): SMTP settings in `.env`; needs an SMTP account (company mailbox or a provider) — can be skipped on the test server (reset links shown to Super Admin only).
- **Data residency:** all data, files and backups stay on the company's server.

---

## 6. Security checklist
- Better Auth (email+password, password reset by email, argon2id hashing); **TOTP 2FA required** for Super Admin and Accounts; secure httpOnly session cookies; lockout + rate limiting on login and upload endpoints.
- RLS enabled on **every** table, default-deny; policies tested with SQL tests (as each role/region).
- Zod validation on all server actions; no service-role key in the browser; secrets in env only.
- Append-only audit log; immutable approved reports and issued invoices (void/credit-note instead of edit).
- File upload allow-list, size caps, malware scan hook point (optional).
- Employee personal data (ID/iqama docs) in a restricted bucket visible to Branch Admin (own region) and Super Admin only.

---

## 7. Delivery phases (each ends with working, tested, demo-able functionality)

| # | Phase | Delivers | Exit criteria |
|---|---|---|---|
| 0 ✅ | **Foundation** (done) | Next.js app, Tailwind design tokens, shells (Super Admin, region, accounts, mobile employee), native PostgreSQL + SQL migration runner, Better Auth + enforced 2FA, RBAC/RLS helpers + `withUser`, append-only audit, seed runner, systemd/Caddy deploy files, backup/restore scripts | Login + 2FA work for every role shell; 17 RLS tests pass; production build passes |
| 1 ✅ | **Organisation & people** (done) | Regions/cities management, 13 departments + 13 designations, authorised headcount (DB-enforced, editable matrix), employee CRUD with photo, certifications, skills, private documents, region transfers with history, sign-in accounts issued by Super Admin with forced first-login password change, attendance (mobile check-in + admin correction), user accounts, editable role/permission matrix | 70 positions modelled; 28 DB tests pass (region isolation, headcount cap, transfer rights, file access); full flow verified in the browser |

**Phase 1 design decisions (so they are not re-litigated):** employee numbers are immutable and keep the region of hire (`OAG-R1-021` stays after a move to Western); Branch Managers do **not** hold `employee.documents` (HR documents are visible to Branch Administrators and Super Admin only; adjustable in the matrix); only Super Admin creates sign-in accounts and transfers people; temporary passwords are shown once and must be changed at first sign-in; the role matrix is editable and the seed never overwrites admin edits; departed employees lose their login automatically.
| 2 ✅ | **Equipment** (done) | 12 categories + 87 types seeded (calibration/inspection flags are proposed defaults, editable by Super Admin in Equipment → Catalogue for QA review); a separate asset register per region with generated IDs (`EQ01-R1-000001`) and QR codes; certificates drive calibration/inspection due dates; maintenance and repair take an item out of service and back; allocation to projects (no double-booking, calibration and inspection must cover the whole period); inter-region transfers (region requests, Head Office approves, receiving region confirms; ownership changes only at receipt, ID and history kept); regional and consolidated dashboards with KPI strip, table and card views, filters (category, status, ID or name, calibration/inspection state), region comparison, utilisation report, printable QR label sheet, QR scan page (sign-in required, no data on the label) | 63 DB tests pass (region isolation, certificate-driven dates, allocation rules, transfer state machine and visibility); verified in the browser as branch admin, branch manager and Super Admin, desktop and 375 px |
| 3a ✅ | **Client portal & RFQ intake** (done) | Client portal designed from the supplied mockup (steel rail, welcome band, KPI tiles, recent RFQs, summary, documents, how-it-progresses, quick actions, support card); 563-service catalogue in the database; client companies with portal logins (Super Admin creates them); RFQ submit with service picker and attachments, status timeline, cancel, notifications; Head Office RFQ list, triage (review → assign region + Branch Manager → decline with reason) | 41 DB tests pass (client isolation, RFQ status machine, file access); verified in the browser end to end |
| 3b ✅ | **Estimation & quotation** (done) | Branch Manager prices the RFQ line by line (VAT 15%, validity, terms) → Head Office approves, returns or issues → client accepts or rejects → **project created automatically with the service code as its code name** (`NDT-002-R1-26-0001`) | Rules and permissions proven by DB tests; full path exercised through the UI |
| 4/6/7-lite ✅ | **Projects, released documents, invoicing** (done, first slice) | Region manages project status/dates; uploads and releases reports and certificates to the client; verifies completion and requests the invoice; **Head Office Accounts only** create/issue invoices (from the quotation lines), record payments with numbered receipts, confirm client payment notices; overview of invoiced / collected / outstanding by region | Overpayment, edit-after-issue, wrong-role and cross-client access all blocked in the database |
| 3c ✅ | **Client portal, complete** (done) | The portal exactly as designed in the supplied mockup: dashboard, My RFQs, Quotations (accept/reject), Projects, Service Requests, Reports & Certificates, Invoices & Payments (incl. “Make a payment” notice), Service History, Upcoming Services, search, notifications, company profile | Every card on the dashboard is calculated from records |

**Still ahead of the commercial slice:** crews, checklists, evidence capture and the QA/QC-approved report engine (Phases 4–6 proper) will feed the same *released documents* the client already sees; ZATCA e-invoicing; equipment (Phase 2).

**Phase 3a design decisions:** client users get **no staff role** (they are identified by `client_contacts`, so they can never inherit region scope); an RFQ is visible to its client, to Head Office, and to its assigned region only; clients can only cancel, and only before assignment; every status move is checked and logged by the database; RFQ files follow the RFQ's visibility; the mockup's quotations, projects, reports, invoices and "upcoming services" widgets appear when those modules exist, not before (the dashboard shows only figures it can really calculate).
| 4 ✅ (crews slice) | **Crews, availability, tasks** (done; equipment reservations came with Phase 2) | Crew builder on each project: crews, members with a project role and dates; the database refuses other regions, inactive staff, a second team leader, and any overlap with another crew unless a manager (`crew.override`) records a reason (audited, shown as “Double-assigned”); free/busy and lapsing certificates are shown when picking a person; crews freeze when a project is completed or cancelled; region availability board (people x 14 days) and open tasks; tasks assigned to crew members with a due date; the assignee accepts, starts and completes on the phone (completion note required), only managers cancel or edit; employees see their assignments on Today and all their tasks under Tasks; people are notified | 71 DB tests pass (isolation, gates, overlap + override, task state machine); verified in the browser as manager and technician, desktop and 375 px. **Not yet:** hard certificate gating per service (needs a service-to-certificate map), approved cross-region deployment, leave requests |
| 5 ✅ (placeholder checklist) | **Employee portal & execution** (done with a placeholder checklist; the real checklists come from the client) | Checklist templates (draft → approved → frozen, new versions, retire) managed by QA/QC and Head Office; assigning a task with a checklist snapshots it; phone checklist runner (yes/no, pass/fail, measurement with limits, list, text, photo); the database computes pass/fail and demands a remark for a fail; photo evidence per item or per task (camera or gallery), linked to task, employee and project; a task cannot be completed until required answers and photos exist | 80 DB tests pass; verified in the browser on a 375 px phone |
| 6 ✅ (first slice) | **Reports & QA/QC** (done, printable HTML instead of a PDF engine) | Technician prepares a report from a completed task; submitting freezes a snapshot (project, checklist results, photos); QA/QC approves or returns it with a reason, never its own submitter; approved reports are immutable; a manager releases an approved report to the client, who sees it and its photos in Reports & Certificates; print or save as PDF from the browser | Reject → revise → resubmit → approve → release loop proven by tests and in the browser. **Not yet:** supervisor verification step, corrective actions, public verification link, a generated PDF file |
| 7 | **Head Office accounts** | Invoice requests, invoices, payments, receipts, VAT/tax profile, revenue & outstanding by region, consolidated statements, manager read-only payment status | Manager cannot create/edit an invoice (proved by test) |
| 8 | **Super Admin command centre** | Company KPIs, five-region comparison, drill-down, consolidated reports (CSV/PDF), overdue monitor | All figures traceable to SQL; no hardcoded numbers |
| 9 | **Training & HSE** | Courses/sessions/students/attendance/certificates; HSE checklists/incidents/compliance | Coordinator & HSE portals functional |
| 10 | **Hardening & release** | E2E (Playwright) for the headline workflow, perf indexes, backups, error monitoring, deployment, admin/user guides | Headline workflow passes on staging |

Training/HSE (9) can move earlier if Training is a priority; phases 3–7 are the critical business path.

## 8. Testing strategy
- **RLS tests** (SQL, run per role × region × table) — the most important suite.
- Unit tests for workflow transitions, availability rules, headcount quota, numbering.
- Playwright E2E: RFQ → quotation → project → crew → checklist → evidence → report → QA/QC → invoice → payment.
- Dashboard tests: seed known data, assert computed totals.

## 9. Seed data policy
- **Reference seeds (production-safe):** regions, cities, designations, quotas, EQ-01…12 + 87 types, the 563-service catalog from `service-catalog.csv` (§1A), permissions matrix.
- **Checklist templates** are seeded as `draft` skeletons per service group; OAGITECH QA must review/approve real acceptance criteria — I won't invent code-specific acceptance limits.
- **Demo seed (optional, `is_sample=true`):** sample employees, assets, clients, a full project — wipeable with one command.

## 10. Risks & open questions
1. **Missing screenshots** — please share them; they may change structure/labels.
2. **Head Office accounts staff** count and names (outside the 70)?
3. **Pressure-testing staffing** (no designation) — confirm default mapping or add a designation.
4. **ZATCA e-invoicing** — needed at launch or later? (Affects invoice number format, XML/QR.)
5. **Arabic/RTL** needed? (Cheaper to decide now.)
6. **Client portal scope** — RFQ + approval + invoice view, or RFQ intake only?
7. ~~Integration with the "larger ERP"~~ — **resolved:** no other ERP exists; this is the base system.
8. **Project code format** — confirm the default `{SERVICE_CODE}-{R#}-{YY}-{NNNN}` and the multi-service rule in §1A (one project + work lines vs. one project per service).
9. **Proposed codes** (SIN, PPE, TRN, WQA, AIM — 297 services) need your approval or your own numbering before they are locked; codes are immutable once used on a project.
10. **Staffing gaps for catalog services:** Civil testing (25), Pressure testing (26) and Software/IT (30) have no matching designation in the 14-person regional structure and no equipment category for civil testing. Defaults: Civil/Pressure → NDT Technician + Equipment Inspector + QA/QC; Software → a Head Office IT team (not in the 70). Please confirm.
11. **Profile capabilities with no service list** (workplace safety audits, contractor safety audits, pre-mobilization verification, hot-work/excavation/LOTO field controls, QA/QC management) — add as coded services, or leave out?
12. **Hosting / Supabase project** — **resolved:** self-hosted on the company's Ubuntu server, internet-reachable, test server first. Still needed: a **domain/subdomain pointing at the test server** so Caddy can issue a real HTTPS certificate (phones require HTTPS for installing the employee portal and reliable camera access), and the server's SSH access when I'm ready to deploy.
