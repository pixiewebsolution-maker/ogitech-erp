import type { Metadata } from "next";
import Link from "next/link";
import { requireContext } from "@/lib/session";
import { withUser } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { EmptyState, PageHeader, Panel } from "@/components/ui/primitives";
import { markAllNotificationsRead } from "@/modules/account/notifications";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

export default async function ClientNotifications() {
  const ctx = await requireContext();
  const rows = await withUser(ctx.userId, (tx) => tx.rows<{ id: string; title: string; body: string | null; created_at: Date; read_at: Date | null; entity_type: string | null; entity_id: string | null }>(
    `select id, title, body, created_at, read_at, entity_type, entity_id from notifications where user_id = $1 order by created_at desc limit 50`, [ctx.userId]));
  const unread = rows.filter((r) => !r.read_at).length;

  return (
    <>
      <PageHeader title="Notifications" description="Updates on your requests."
        actions={unread > 0 && <ActionForm action={markAllNotificationsRead} className="space-y-0" successMessage={false}><SubmitButton variant="secondary" pendingLabel="Marking…">Mark all as read</SubmitButton></ActionForm>} />
      <Panel flush>
        {rows.length === 0 ? <EmptyState title="Nothing yet">When we review, assign or quote one of your requests, you will be told here.</EmptyState> : (
          <ul>
            {rows.map((n) => {
              const inner = (
                <>
                  <span aria-hidden className={`mt-1.5 size-2.5 shrink-0 rounded-full ${n.read_at ? "bg-line-strong" : "bg-steel"}`} />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm ${n.read_at ? "text-ink-2" : "font-semibold text-ink"}`}>{n.title}</span>
                    {n.body && <span className="block text-[13px] text-ink-2">{n.body}</span>}
                    <span className="block text-[13px] text-ink-3">{fmtDateTime(n.created_at)}</span>
                  </span>
                </>
              );
              return (
                <li key={n.id} className="border-b border-line last:border-0">
                  {n.entity_type === "rfq" && n.entity_id
                    ? <Link href={`/client/rfqs/${n.entity_id}`} className="flex gap-3 px-5 py-4 hover:bg-sunken">{inner}</Link>
                    : <div className="flex gap-3 px-5 py-4">{inner}</div>}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
