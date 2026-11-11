import { z } from "zod";

export type Tone = "ok" | "watch" | "restrict" | "reject" | "info" | "neutral";

export const RFQ_STATUSES = ["submitted", "under_review", "assigned", "in_estimation", "quoted", "accepted", "declined", "cancelled"] as const;
export type RfqStatus = (typeof RFQ_STATUSES)[number];

export const RFQ_STATUS: Record<RfqStatus, { label: string; tone: Tone; client: string }> = {
  submitted: { label: "Submitted", tone: "info", client: "We have received your request." },
  under_review: { label: "Under review", tone: "watch", client: "Head Office is reviewing your request." },
  assigned: { label: "Assigned", tone: "info", client: "Your request has been passed to our regional team." },
  in_estimation: { label: "Preparing estimate", tone: "watch", client: "Our team is preparing the scope and price." },
  quoted: { label: "Quotation ready", tone: "ok", client: "Your quotation is ready for approval." },
  accepted: { label: "Accepted", tone: "ok", client: "You accepted the quotation." },
  declined: { label: "Declined", tone: "reject", client: "We could not take this request." },
  cancelled: { label: "Cancelled", tone: "neutral", client: "This request was cancelled." },
};

/** RFQs that are still moving (not finished either way). */
export const OPEN_STATUSES: RfqStatus[] = ["submitted", "under_review", "assigned", "in_estimation", "quoted"];

export const rfqSchema = z.object({
  title: z.string().trim().min(3, "Give the request a short title").max(150, "Keep the title under 150 characters"),
  site_location: z.string().trim().min(2, "Where will the work take place?").max(200),
  required_by: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")]),
  description: z.string().trim().min(10, "Describe the scope in a sentence or two").max(4000, "Keep the description under 4000 characters"),
  services: z.array(z.string().regex(/^[A-Z]{3}-\d{3}$/)).min(1, "Select at least one service").max(30, "Select up to 30 services per RFQ"),
  related_project_id: z.union([z.literal(""), z.string().uuid()]).optional(),
});

export const assignSchema = z.object({
  region_id: z.string().uuid("Select a region"),
  manager_id: z.string().uuid("Select the regional manager"),
  note: z.string().trim().max(500),
});

export const declineSchema = z.object({ note: z.string().trim().min(5, "Give the client a short reason").max(500) });
