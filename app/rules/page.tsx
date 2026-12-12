import { connection } from "next/server";
import { Suspense } from "react";
import { Rules } from "@/components/dashboard/rules";
import { Shell } from "@/components/dashboard/shell";
import { TopBar } from "@/components/dashboard/top-bar";
import { Sidebar } from "@/components/dashboard/sidebar";
import { TableSkeleton } from "@/components/dashboard/skeletons";
import { choices, token } from "@/lib/github";
import { rules } from "@/lib/rules";

async function List() {
  // Read from this machine's database on every visit.
  await connection();
  // What is stored here belongs to whoever runs the app, not to every visitor who signs in.
  if (process.env.AUTH_GITHUB_ID)
    return <p className="text-muted-foreground">This page needs an app you run yourself.</p>;
  const personal = token();
  // The pickers are a convenience: with no answer from GitHub a rule can still be switched and deleted.
  const found = personal ? await choices(personal).catch(() => null) : null;
  return (
    <Rules
      rules={rules()}
      repositories={[
        ...(found?.owners ?? []).map((owner) => ({ value: `${owner}/*`, note: "every repository" })),
        ...(found?.repositories ?? []).map((value) => ({ value })),
      ]}
      people={(found?.people ?? []).map((person) => ({ value: person.login, avatar: person.avatar }))}
    />
  );
}

export default function RulesPage() {
  return (
    <Shell sidebar={<Sidebar />}>
      <TopBar page="Automations" />
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-medium tracking-tight">Automations</h1>
          <p className="text-lg text-muted-foreground">
            What the agent always does in a repository, and which review requests it picks up by itself.
          </p>
        </div>
      </div>
      <Suspense fallback={<TableSkeleton />}>
        <List />
      </Suspense>
    </Shell>
  );
}
