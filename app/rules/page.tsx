import { connection } from "next/server";
import { Suspense } from "react";
import { Requests } from "@/components/dashboard/requests";
import { Rules } from "@/components/dashboard/rules";
import { Shell } from "@/components/dashboard/shell";
import { Sidebar } from "@/components/dashboard/sidebar";
import { TableSkeleton } from "@/components/dashboard/skeletons";
import { rules } from "@/lib/rules";

async function List() {
  // Read from this machine's database on every visit.
  await connection();
  return <Rules rules={rules()} />;
}

export default function RulesPage() {
  return (
    <Shell sidebar={<Sidebar />}>
      <div className="flex items-end justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-medium tracking-tight">Rules</h1>
          <p className="text-lg text-muted-foreground">
            What the agent always does in a repository, and which review requests it picks up by itself.
          </p>
        </div>
        <Requests />
      </div>
      <Suspense fallback={<TableSkeleton />}>
        <List />
      </Suspense>
    </Shell>
  );
}
