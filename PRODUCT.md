# Product

<!-- impeccable:product-schema 1 -->

> Derived from the written brief (docs/PLAN.md) without a separate interview; every fact below comes from that brief or the OAGITECH PDFs. Correct anything that is wrong.

## Platform

web

## Stack
Next.js (App Router) · React · TypeScript · Tailwind CSS 4 · PostgreSQL (self-hosted on the company's Ubuntu server, no Docker) · Better Auth.

## Users
OAGITECH staff and clients in Saudi Arabia.
- Head Office (Yanbu): Super Admin and Accounts team, at desks, all five regions.
- Regional office staff (5 regions): Branch Manager, Branch Administrator, QA/QC Engineer, HSE Officer, Training Coordinator, at desks.
- Field staff (NDT/Calibration technicians and helpers, underwater/lifting/equipment inspectors, diving supervisor): on a phone, on site, often outdoors in strong light, uploading photographs and completing checklists.
- Clients (external, from Phase 3): submit RFQs, approve quotations, view invoices.

## Product Purpose
One ERP for an inspection, testing, calibration, training and underwater-services company: regions, employees, equipment registers, clients, RFQs, quotations, projects, crews, digital checklists with photographic evidence, QA/QC-approved reports, and Head Office invoicing. Success: every job is traceable from RFQ to paid invoice, and no user sees data outside their authorisation.

## Positioning
Built around the company's own service codes (NDT-003, CAL-021, UWI-004 …): a service code is the code name of the project, printed on checklists, reports and invoices.

## Operating Context
Five regional branches plus Head Office. Equipment and calibration due dates, certificates and QR-labelled assets drive daily work. Report statuses follow the company's own vocabulary: compliant, observation, restricted-use, reject.

## Capabilities and Constraints
Strict region-level data isolation enforced in the database. Accounts centralised at Head Office. Self-hosted. English UI now; Arabic/RTL undecided. SAR currency, 15% VAT.

## Brand Commitments
Company name "OAGI TECH" (affiliate of Radwa Gulf Group of Companies), Yanbu. Tagline from the company profile: "Integrated Inspection & Technical Assurance"; "One asset ID · one controlled record · one clear status". Brief: serious industrial operations ERP, clean, minimal, consistent typography, no excessive animation, no unnecessary gradients or decoration.

## Evidence on Hand
Company profile PDF, equipment/service master-list PDFs, docs/service-catalog.csv. No logo file yet: use a typographic wordmark until one is supplied. No customers, testimonials or metrics exist; none may be invented.

## Product Principles
1. Status must be unmistakable: the same four-state vocabulary everywhere.
2. Data first: dense, scannable tables and honest empty states over decoration.
3. Field-first on phones: large targets, high contrast, camera upload one tap away.
4. Authorisation is invisible when right and explicit when denied.

## Accessibility & Inclusion
WCAG AA contrast, visible keyboard focus, readable in direct sunlight on phones. Arabic/RTL not yet required.
