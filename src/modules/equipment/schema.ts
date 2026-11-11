import { z } from "zod";

export type Tone = "ok" | "watch" | "restrict" | "reject" | "info" | "neutral";

const uuid = z.string().uuid("Select a value");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");
const optDate = z.union([z.literal(""), date]);

export const ASSET_STATUS: Record<string, { label: string; tone: Tone }> = {
  available: { label: "Available", tone: "ok" },
  under_calibration: { label: "Under calibration", tone: "watch" },
  under_maintenance: { label: "Under maintenance", tone: "restrict" },
  out_of_service: { label: "Out of service", tone: "reject" },
  disposed: { label: "Disposed / retired", tone: "neutral" },
};
export const CONDITIONS = ["new", "good", "fair", "poor"] as const;

export const assetSchema = z.object({
  type_id: uuid,
  branch_id: uuid,
  name: z.string().trim().min(2, "Enter a name").max(150),
  manufacturer: z.string().trim().max(100),
  model: z.string().trim().max(100),
  serial_no: z.string().trim().max(100),
  purchase_date: optDate,
  supplier: z.string().trim().max(120),
  purchase_cost: z.union([z.literal(""), z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter a cost like 12500.00")]),
  custodian_employee_id: z.union([z.literal(""), uuid]),
  condition: z.enum(CONDITIONS),
  quantity: z.string().trim().regex(/^\d{1,5}$/, "Enter a whole number").refine((v) => Number(v) >= 1, "At least 1"),
  notes: z.string().trim().max(1000),
});

export const certSchema = z.object({
  kind: z.enum(["calibration", "inspection"]),
  cert_number: z.string().trim().max(80),
  issued_on: date,
  expires_on: date,
  issuer: z.string().trim().max(120),
}).refine((v) => v.expires_on >= v.issued_on, { path: ["expires_on"], message: "Expiry must be on or after the issue date" });

export const maintSchema = z.object({
  kind: z.enum(["preventive", "repair", "calibration", "inspection"]),
  description: z.string().trim().min(3, "Describe the work").max(300),
  vendor: z.string().trim().max(120),
});

export const statusSchema = z.object({ status: z.enum(["available", "out_of_service", "disposed"]) });

export const allocSchema = z.object({
  asset_id: uuid,
  from: date,
  to: date,
  note: z.string().trim().max(200),
}).refine((v) => v.to >= v.from, { path: ["to"], message: "End must be on or after the start" });

export const transferSchema = z.object({ to_region_id: uuid, reason: z.string().trim().max(300) });

export function dueState(due: string | null, warnDays: number, today = new Date().toISOString().slice(0, 10)): { tone: Tone; label: string } | null {
  if (!due) return null;
  const d = Math.round((Date.parse(due) - Date.parse(today)) / 86_400_000);
  if (d < 0) return { tone: "reject", label: `Overdue ${-d} d` };
  if (d <= warnDays) return { tone: "restrict", label: `Due in ${d} d` };
  return { tone: "ok", label: "Valid" };
}
