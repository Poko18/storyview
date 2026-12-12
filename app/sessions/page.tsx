import { connection } from "next/server";
import { Suspense } from "react";
import { RefreshButton } from "@/components/dashboard/refresh-button";
import { SessionRows } from "@/components/dashboard/session-rows";
import { Shell } from "@/components/dashboard/shell";
import { TopBar } from "@/components/dashboard/top-bar";
import { Sidebar } from "@/components/dashboard/sidebar";
import { TableSkeleton } from "@/components/dashboard/skeletons";
import { heads, sessions } from "@/lib/agent";
import { pullName } from "@/lib/agents";

async function Rows() {
  // What is on this machine right now, so never from a cache.
  await connection();
  const [rows, known] = await Promise.all([sessions(), heads()]);
  return (
    <SessionRows
      rows={rows.map((row) => ({
        ...row,
        ...known[pullName(row).toLowerCase()],
        reviewed: row.reviewedAt
          ? new Date(row.reviewedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })
          : undefined,
      }))}
    />
  );
}

export default function Sessions() {
  return (
    <Shell sidebar={<Sidebar />}>
      <TopBar page="Sessions" />
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-medium tracking-tight">Sessions</h1>
          <p className="text-lg text-muted-foreground">
            Every agent session and worktree on this machine. A worktree stays until you delete it.
          </p>
        </div>
        <RefreshButton />
      </div>
      <section aria-label="Sessions" className="overflow-hidden rounded-3xl border border-border bg-surface">
        <Suspense fallback={<TableSkeleton />}>
          <Rows />
        </Suspense>
      </section>
    </Shell>
  );
}
