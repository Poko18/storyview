import { connection } from "next/server";
import { Suspense } from "react";
import { Findings } from "@/components/dashboard/findings";
import { Shell } from "@/components/dashboard/shell";
import { TopBar } from "@/components/dashboard/top-bar";
import { Sidebar } from "@/components/dashboard/sidebar";
import { TableSkeleton } from "@/components/dashboard/skeletons";
import { findings } from "@/lib/findings";
import { choices, token } from "@/lib/github";
import { listRepairs } from "@/lib/repair";
import { listScans } from "@/lib/scan";

async function Loaded() {
  // Read from this machine's database on every visit.
  await connection();
  // What is stored here belongs to whoever runs the app, not to every visitor who signs in.
  if (process.env.AUTH_GITHUB_ID)
    return <p className="text-muted-foreground">This page needs an app you run yourself.</p>;
  const personal = token();
  const found = personal ? await choices(personal).catch(() => null) : null;
  return (
    <Findings
      scans={listScans()}
      repairs={listRepairs()}
      findings={findings()}
      repositories={(found?.repositories ?? []).map((value) => ({ value }))}
    />
  );
}

export default function FindingsPage() {
  return (
    <Shell sidebar={<Sidebar />}>
      <TopBar page="Debugging" />
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-medium tracking-tight">Debugging</h1>
          <p className="text-lg text-muted-foreground">
            Agents scan your repositories for bugs, and repair the ones you pick
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <Suspense fallback={<TableSkeleton />}>
          <Loaded />
        </Suspense>
      </div>
    </Shell>
  );
}
