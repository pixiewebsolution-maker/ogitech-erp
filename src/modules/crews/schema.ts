import { z } from "zod";

export type Tone = "ok" | "watch" | "restrict" | "reject" | "info" | "neutral";

const uuid = z.string().uuid("Select a value");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");

export const PROJECT_ROLES = ["Team leader", "Supervisor", "NDT technician", "Calibration technician", "Inspector", "Diver", "Standby diver", "QA/QC", "HSE officer", "Helper"] as const;

export const TASK_STATUS: Record<string, { label: string; tone: Tone }> = {
  assigned: { label: "Assigned", tone: "watch" },
  accepted: { label: "Accepted", tone: "info" },
  in_progress: { label: "In progress", tone: "restrict" },
  completed: { label: "Completed", tone: "ok" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
/** What the assignee can do next. */
export const TASK_NEXT: Record<string, { to: string; label: string } | undefined> = {
  assigned: { to: "accepted", label: "Accept task" },
  accepted: { to: "in_progress", label: "Start work" },
  in_progress: { to: "completed", label: "Mark completed" },
};

export const crewSchema = z.object({ name: z.string().trim().min(2, "Enter a crew name").max(80), notes: z.string().trim().max(300) });

export const memberSchema = z.object({
  employee_id: uuid,
  project_role: z.enum(PROJECT_ROLES, { message: "Select a role" }),
  responsibility: z.string().trim().max(200),
  from: date,
  to: date,
  override_reason: z.string().trim().max(300).default(""),   // not on the form for people without the override permission
}).refine((v) => v.to >= v.from, { path: ["to"], message: "End must be on or after the start" });

export const taskSchema = z.object({
  title: z.string().trim().min(3, "Describe the task").max(150),
  instructions: z.string().trim().max(1000),
  assignee_id: uuid,
  line_no: z.union([z.literal(""), z.string().regex(/^\d{1,3}$/)]),
  template_id: z.union([z.literal(""), uuid]),
  due_on: z.union([z.literal(""), date]),
});

/** Messages our triggers raise are written for people; anything else stays generic. */
export const CREW_MESSAGES = /checklist incomplete|already assigned|only a manager|another region|not active|planning or in progress|not in a crew|cannot be moved|completion note|cannot move from|task cannot be changed|only the assignee|cannot be reassigned|unknown/i;
