import { z } from "zod";

export type Tone = "ok" | "watch" | "restrict" | "reject" | "info" | "neutral";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");
const optDate = z.union([z.literal(""), date]);
const money = (label: string) =>
  z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/, `Enter ${label} as a number, e.g. 1250.50`).refine((v) => Number(v) >= 0, `${label} cannot be negative`);

/* ------------------------------------------------------------------ quotations */
export const QUOTE_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" },
  pending_approval: { label: "Awaiting Head Office", tone: "watch" },
  sent: { label: "Awaiting decision", tone: "info" },
  accepted: { label: "Accepted", tone: "ok" },
  rejected: { label: "Rejected", tone: "reject" },
  expired: { label: "Expired", tone: "neutral" },
  superseded: { label: "Superseded", tone: "neutral" },
};

export const quoteMetaSchema = z.object({
  valid_until: date.refine((d) => d >= new Date().toISOString().slice(0, 10), "Choose a date in the future"),
  terms: z.string().trim().max(3000),
});

export const lineSchema = z.object({
  service_code: z.union([z.literal(""), z.string().regex(/^[A-Z]{3}-\d{3}$/, "Pick a service from the list")]),
  description: z.string().trim().min(3, "Describe the line").max(300),
  qty: z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/, "Enter a quantity").refine((v) => Number(v) > 0, "Quantity must be above zero"),
  unit: z.string().trim().min(1, "Enter a unit").max(20),
  unit_price: money("the unit price"),
});

export const decisionSchema = z.object({ note: z.string().trim().max(500) });

/* ------------------------------------------------------------------ projects */
export const PROJECT_STATUS: Record<string, { label: string; tone: Tone }> = {
  planning: { label: "Planning", tone: "info" },
  in_progress: { label: "In Progress", tone: "info" },
  work_completed: { label: "Work completed", tone: "watch" },
  completed: { label: "Completed", tone: "ok" },
  on_hold: { label: "On hold", tone: "restrict" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
export const PROJECT_NEXT: Record<string, string[]> = {
  planning: ["in_progress", "on_hold", "cancelled"],
  in_progress: ["work_completed", "on_hold", "cancelled"],
  on_hold: ["planning", "in_progress", "cancelled"],
  work_completed: ["completed", "in_progress"],
  completed: [],
  cancelled: [],
};
export const ACTIVE_PROJECT = ["planning", "in_progress", "work_completed", "on_hold"];

export const projectSchema = z.object({
  status: z.enum(["planning", "in_progress", "work_completed", "completed", "on_hold", "cancelled"]),
  start_date: optDate,
  end_date: optDate,
}).refine((v) => !v.start_date || !v.end_date || v.end_date >= v.start_date, { path: ["end_date"], message: "End must be on or after the start" });

export const docSchema = z.object({
  kind: z.enum(["report", "certificate", "other"]),
  title: z.string().trim().min(3, "Enter a title").max(150),
  issued_on: optDate,
});

/* ------------------------------------------------------------------ invoices & payments */
export const INVOICE_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" },
  issued: { label: "Unpaid", tone: "info" },
  partially_paid: { label: "Partly paid", tone: "watch" },
  paid: { label: "Paid", tone: "ok" },
  void: { label: "Void", tone: "neutral" },
};

export const issueSchema = z.object({ due_date: date, notes: z.string().trim().max(1000) });

export const paymentSchema = z.object({
  amount: money("the amount").refine((v) => Number(v) > 0, "Amount must be above zero"),
  method: z.enum(["bank_transfer", "cheque", "cash", "other"]),
  reference: z.string().trim().max(120),
  received_on: date,
});

export const noticeSchema = z.object({
  amount: money("the amount").refine((v) => Number(v) > 0, "Amount must be above zero"),
  reference: z.string().trim().min(2, "Enter the transfer reference").max(120),
  paid_on: date.refine((d) => d <= new Date().toISOString().slice(0, 10), "The payment date cannot be in the future"),
});
