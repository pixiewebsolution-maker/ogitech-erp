// Permission catalogue and role matrix. Permissions are checked server-side AND inside RLS policies (app.has_perm).
// Reading rows is mostly governed by region scope in RLS; these keys gate actions and sensitive reads.
// NOTE: the external `client` role is added in Phase 3 with its own identity model (clients must never get a global role).
export const PERMISSIONS: Record<string, [string, string][]> = {
  organisation: [
    ["region.manage", "Create and edit regions and branches"],
    ["dashboard.global", "View company-wide dashboard and compare regions"],
    ["dashboard.region", "View a regional operations dashboard"],
    ["report.consolidated", "Generate consolidated cross-region reports"],
  ],
  administration: [
    ["user.read", "View user accounts and role assignments"],
    ["user.manage", "Create users, assign roles, activate/deactivate accounts"],
    ["role.manage", "Edit roles and the permission matrix"],
    ["settings.manage", "Change system settings"],
    ["audit.read", "Read the audit log"],
  ],
  employees: [
    ["employee.read", "View employee records"],
    ["employee.manage", "Add and edit employees"],
    ["employee.transfer", "Transfer employees between regions"],
    ["employee.documents", "Manage employee documents"],
    ["attendance.read", "View attendance"],
    ["attendance.manage", "Record and correct attendance"],
  ],
  equipment: [
    ["equipment.read", "View equipment register"],
    ["equipment.manage", "Register and edit equipment"],
    ["equipment.maintenance", "Record maintenance, calibration and inspection"],
    ["equipment.transfer.request", "Request an inter-region equipment transfer"],
    ["equipment.transfer.approve", "Approve or reject equipment transfers"],
  ],
  clients: [
    ["client.read", "View client records"],
    ["client.manage", "Add and edit clients"],
  ],
  sales: [
    ["rfq.read", "View RFQs"],
    ["rfq.submit", "Submit an RFQ (clients)"],
    ["rfq.triage", "Receive and review RFQs at Head Office"],
    ["rfq.assign", "Assign an RFQ to a region and manager"],
    ["estimation.manage", "Prepare and submit estimations"],
    ["quotation.read", "View quotations"],
    ["quotation.issue", "Review and issue quotations to clients"],
    ["quotation.respond", "Accept or reject a quotation (clients)"],
  ],
  projects: [
    ["project.read", "View projects"],
    ["project.create", "Create projects from accepted quotations"],
    ["project.manage", "Manage project scope, schedule and status"],
    ["crew.manage", "Create crews and assign people and equipment"],
    ["crew.override", "Authorise an overlapping crew or equipment assignment"],
  ],
  execution: [
    ["task.read", "View assigned tasks"],
    ["task.update", "Update assigned task status"],
    ["checklist.complete", "Complete inspection checklists"],
    ["checklist.template.manage", "Create and approve checklist templates"],
    ["evidence.upload", "Upload photographs, documents and videos"],
  ],
  reporting: [
    ["report.read", "View service reports"],
    ["report.submit", "Submit a service report for review"],
    ["report.verify", "Supervisor verification of reports"],
    ["report.approve", "QA/QC approval or rejection of reports"],
    ["corrective_action.manage", "Raise and close corrective actions"],
  ],
  finance: [
    ["invoice_request.create", "Raise an invoice request for a completed project"],
    ["finance.region_status", "View payment status of own-region projects (read only)"],
    ["invoice.read", "View invoices and receipts"],
    ["invoice.manage", "Create and manage official invoices"],
    ["payment.manage", "Record payments and issue receipts"],
    ["tax.manage", "Manage tax information"],
    ["finance.report", "Generate financial reports and statements"],
  ],
  training: [["training.manage", "Manage courses, sessions, students and attendance"]],
  hse: [
    ["hse.manage", "Manage safety checklists, inspections and compliance"],
    ["hse.incident", "Record safety incidents"],
  ],
};

export type RoleDef = {
  key: string;
  name: string;
  description: string;
  scope: "global" | "region";
  requires2fa?: boolean;
  perms: string[] | "*";
};

const FIELD = ["task.read", "task.update", "checklist.complete", "evidence.upload", "equipment.read", "project.read"];

export const ROLES: RoleDef[] = [
  { key: "super_admin", name: "Super Admin", scope: "global", requires2fa: true, perms: "*",
    description: "Full access to all regions and modules (Head Office)." },
  { key: "accounts_manager", name: "Accounts Manager", scope: "global", requires2fa: true,
    description: "Head Office accounts: invoices, payments, tax and financial reporting across all regions.",
    perms: ["project.read", "quotation.read", "client.read", "invoice.read", "invoice.manage", "payment.manage",
      "tax.manage", "finance.report", "dashboard.global", "report.consolidated"] },
  { key: "accounts_officer", name: "Accounts Officer", scope: "global", requires2fa: true,
    description: "Head Office accounts: invoicing and payment recording across all regions.",
    perms: ["project.read", "quotation.read", "client.read", "invoice.read", "invoice.manage", "payment.manage", "finance.report"] },
  { key: "branch_manager", name: "Branch Manager", scope: "region",
    description: "Runs one regional branch: clients, estimations, projects, crews and review.",
    perms: ["dashboard.region", "user.read", "employee.read", "attendance.read", "equipment.read",
      "equipment.transfer.request", "client.read", "client.manage", "rfq.read", "estimation.manage", "quotation.read",
      "project.read", "project.create", "project.manage", "crew.manage", "crew.override", "task.read", "report.read",
      "report.verify", "invoice_request.create", "finance.region_status"] },
  { key: "branch_admin", name: "Branch Administrator", scope: "region",
    description: "Regional administration: employee records, documentation, equipment register, project support.",
    perms: ["dashboard.region", "user.read", "employee.read", "employee.manage", "employee.documents", "attendance.read",
      "attendance.manage", "equipment.read", "equipment.manage", "equipment.maintenance", "client.read", "client.manage",
      "rfq.read", "project.read", "project.manage", "crew.manage", "report.read", "finance.region_status"] },
  { key: "ndt_technician", name: "NDT Technician", scope: "region",
    description: "Performs assigned NDT work and submits results.", perms: [...FIELD, "report.submit"] },
  { key: "calibration_technician", name: "Calibration Technician", scope: "region",
    description: "Performs assigned calibration work and uploads certificates.",
    perms: [...FIELD, "report.submit", "equipment.maintenance"] },
  { key: "field_inspector", name: "Field Inspector", scope: "region",
    description: "Underwater, equipment/PPE and lifting inspectors, and the diving supervisor.",
    perms: [...FIELD, "report.submit"] },
  { key: "field_helper", name: "Field Helper", scope: "region",
    description: "NDT and calibration helpers: assigned tasks and evidence.", perms: FIELD },
  { key: "training_coordinator", name: "Training Coordinator", scope: "region",
    description: "Training schedules, students, attendance and documents.",
    perms: ["dashboard.region", "training.manage", "employee.read", "equipment.read", "task.read", "evidence.upload", "report.read"] },
  { key: "qaqc_engineer", name: "QA/QC Engineer", scope: "region",
    description: "Reviews and approves reports, raises corrective actions, maintains quality records.",
    perms: ["dashboard.region", "report.read", "report.approve", "corrective_action.manage", "checklist.template.manage",
      "project.read", "equipment.read", "task.read"] },
  { key: "hse_officer", name: "HSE Officer", scope: "region",
    description: "Safety checklists, inspections, incidents and compliance.",
    perms: ["dashboard.region", "hse.manage", "hse.incident", "evidence.upload", "task.read", "task.update",
      "checklist.complete", "project.read", "equipment.read"] },
];

export function allPermissionKeys(): string[] {
  return Object.values(PERMISSIONS).flatMap((l) => l.map(([k]) => k));
}

export function validateRbac() {
  const keys = allPermissionKeys();
  const known = new Set(keys);
  if (known.size !== keys.length) throw new Error("duplicate permission key");
  for (const r of ROLES) {
    if (r.perms === "*") continue;
    for (const p of r.perms) if (!known.has(p)) throw new Error(`role ${r.key}: unknown permission ${p}`);
  }
}
