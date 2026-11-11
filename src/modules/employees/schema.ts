import { z } from "zod";

const uuid = z.string().uuid("Select a value");
const optionalDate = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")]);

export const EMPLOYEE_STATUSES = ["active", "on_leave", "suspended", "resigned", "terminated"] as const;
export const STATUS_LABEL: Record<(typeof EMPLOYEE_STATUSES)[number], string> = {
  active: "Active", on_leave: "On leave", suspended: "Suspended", resigned: "Resigned", terminated: "Terminated",
};

export const employeeSchema = z.object({
  full_name: z.string().trim().min(2, "Enter the full name").max(120, "Too long"),
  designation_id: uuid,
  department_id: uuid,
  branch_id: uuid,
  email: z.union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email address")]),
  mobile: z.union([z.literal(""), z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a valid mobile number")]),
  joining_date: optionalDate,
  status: z.enum(EMPLOYEE_STATUSES),
  reporting_manager_id: z.union([z.literal(""), uuid]),
  qualifications: z.string().trim().max(2000, "Keep it under 2000 characters"),
});

export const certificationSchema = z.object({
  cert_type: z.string().trim().min(2, "Enter the certificate type (e.g. ISO 9712 UT)").max(120),
  level: z.string().trim().max(40),
  cert_number: z.string().trim().max(80),
  issuer: z.string().trim().max(120),
  issued_on: optionalDate,
  expires_on: optionalDate,
}).refine((v) => !v.issued_on || !v.expires_on || v.expires_on >= v.issued_on, { path: ["expires_on"], message: "Expiry must be after the issue date" });

export const skillSchema = z.object({
  skill: z.string().trim().min(2, "Enter a skill").max(80),
  proficiency: z.enum(["basic", "competent", "advanced", "expert"]),
});

export const documentSchema = z.object({
  doc_type: z.string().trim().min(2, "Select or enter the document type").max(80),
  title: z.string().trim().min(2, "Enter a title").max(150),
  doc_number: z.string().trim().max(80),
  expires_on: optionalDate,
});

export const transferSchema = z.object({
  to_region_id: uuid,
  to_branch_id: uuid,
  effective_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Select the effective date"),
  reason: z.string().trim().max(500),
});

export const DOCUMENT_TYPES = ["Iqama / ID", "Passport", "Contract", "Medical fitness", "Driving licence", "Training certificate", "Other"];

export type Tone = "ok" | "watch" | "restrict" | "reject" | "info" | "neutral";
export const statusTone = (s: string): Tone =>
  s === "active" ? "ok" : s === "on_leave" ? "watch" : s === "suspended" ? "restrict" : s === "terminated" ? "reject" : "neutral";
