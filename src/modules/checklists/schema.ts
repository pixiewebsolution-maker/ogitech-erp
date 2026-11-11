import { z } from "zod";

export type Tone = "ok" | "watch" | "restrict" | "reject" | "info" | "neutral";

export const ITEM_TYPES = [
  { value: "check", label: "Done / not done (yes or no)" },
  { value: "pass_fail", label: "Pass, fail or not applicable" },
  { value: "measurement", label: "Measurement (number, optional limits)" },
  { value: "select", label: "Choose from a list" },
  { value: "text", label: "Free text" },
  { value: "photo", label: "Photo required" },
] as const;
export const ITEM_TYPE_LABEL = Object.fromEntries(ITEM_TYPES.map((t) => [t.value, t.label])) as Record<string, string>;

export const PHASES = [
  { value: "before", label: "Before work" }, { value: "during", label: "During work" }, { value: "after", label: "After work" },
  { value: "equipment", label: "Equipment" }, { value: "other", label: "Other" },
] as const;
export const PHASE_LABEL = Object.fromEntries(PHASES.map((p) => [p.value, p.label])) as Record<string, string>;

export const TEMPLATE_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "watch" }, approved: { label: "Approved", tone: "ok" }, retired: { label: "Retired", tone: "neutral" },
};
export const REPORT_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" }, submitted: { label: "With QA/QC", tone: "watch" },
  approved: { label: "Approved", tone: "ok" }, rejected: { label: "Returned for correction", tone: "reject" },
};
export const RESULT_TONE: Record<string, Tone> = { pass: "ok", fail: "reject", na: "neutral" };
export const RESULT_LABEL: Record<string, string> = { pass: "Pass", fail: "Fail", na: "N/A" };

// Fields shown only for some item types are absent from the form otherwise, so they default to empty.
const num = z.union([z.literal(""), z.string().trim().regex(/^-?\d{1,9}(\.\d{1,4})?$/, "Enter a number")]).default("");

export const templateSchema = z.object({ name: z.string().trim().min(3, "Enter a name").max(120), description: z.string().trim().max(400) });

export const itemSchema = z.object({
  section: z.string().trim().min(1, "Enter a section").max(60),
  label: z.string().trim().min(3, "Enter the question or check").max(200),
  type: z.enum(["check", "pass_fail", "measurement", "text", "select", "photo"], { message: "Select a type" }),
  unit: z.string().trim().max(12).default(""),
  min_value: num,
  max_value: num,
  options: z.string().trim().max(600).default(""),
  required: z.string().optional(),
}).superRefine((v, ctx) => {
  if (v.type === "select" && v.options.split("\n").map((s) => s.trim()).filter(Boolean).length < 2)
    ctx.addIssue({ code: "custom", path: ["options"], message: "Enter at least two options, one per line" });
  if (v.min_value !== "" && v.max_value !== "" && Number(v.min_value) > Number(v.max_value))
    ctx.addIssue({ code: "custom", path: ["max_value"], message: "Maximum must not be below the minimum" });
});

export const answerSchema = z.object({ value: z.string().trim().max(1000), remarks: z.string().trim().max(500) });

export const reportSchema = z.object({ title: z.string().trim().min(3, "Enter a title").max(150), summary: z.string().trim().max(4000) });

/** Messages our triggers raise are written for people. */
export const CHECKLIST_MESSAGES = /accept the task|yes or no|pass, fail|as a number|listed options|uploading a photo|not on the checklist|explain a failed|checklist is closed|give an answer|checklist incomplete|accepted or in progress|cannot be removed|once the task is completed|write a summary|with QA\/QC|only QA|someone other than|say what must|approved report|only a manager can release|only an approved|only the person|cannot be edited|cannot be renamed|add at least one|approved checklist|answer is too long|cannot move from/i;

export type SnapshotItem = {
  id: string; sort: number; section: string; label: string; type: string; unit: string | null; min: number | null; max: number | null; options: string[] | null; required: boolean;
};
