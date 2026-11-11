import type { Metadata } from "next";
import { requireContext } from "@/lib/session";
import { myWork } from "@/modules/crews/queries";
import { TaskCards } from "@/modules/crews/components/my-tasks";
import { EmptyState, Panel } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "My tasks" };
export const dynamic = "force-dynamic";

export default async function MyTasks() {
  const ctx = await requireContext();
  const { tasks } = await myWork(ctx.userId);
  const open = tasks.filter((t) => !["completed", "cancelled"].includes(t.status));
  const done = tasks.filter((t) => t.status === "completed");
  return (
    <>
      <h1 className="text-[30px] font-semibold leading-tight text-ink">My tasks</h1>
      <p className="mt-1 text-sm text-ink-2">Accept a task, start it, and complete it with a short note.</p>
      <div className="mt-6 space-y-6">
        {open.length ? <TaskCards tasks={open} /> : <Panel><EmptyState title="No open tasks">New tasks appear here and you are notified when one is assigned.</EmptyState></Panel>}
        {done.length > 0 && (<section aria-label="Completed"><h2 className="mb-3 text-lg font-semibold">Completed</h2><TaskCards tasks={done.slice(0, 10)} /></section>)}
      </div>
    </>
  );
}
