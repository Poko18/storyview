import { connection } from "next/server";
import { Suspense } from "react";
import { Markers } from "@/components/dashboard/markers";
import { Rules } from "@/components/dashboard/rules";
import { Pins } from "@/components/dashboard/pins";
import { Trackers } from "@/components/dashboard/trackers";
import { Shell } from "@/components/dashboard/shell";
import { TopBar } from "@/components/dashboard/top-bar";
import { Sidebar } from "@/components/dashboard/sidebar";
import { TableSkeleton } from "@/components/dashboard/skeletons";
import { choices, token } from "@/lib/github";
import { markers } from "@/lib/markers";
import { rules } from "@/lib/rules";
import { publicTrackers } from "@/lib/trackers";
import { pins } from "@/lib/pins";

async function List() {
  // Read from this machine's database on every visit.
  await connection();
  const personal = token();
  // The pickers are a convenience: with no answer from GitHub a rule can still be switched and deleted.
  const found = personal ? await choices(personal).catch(() => null) : null;
  const repositories = [
    ...(found?.owners ?? []).map((owner) => ({ value: `${owner}/*`, note: "every repository" })),
    ...(found?.repositories ?? []).map((value) => ({ value })),
  ];
  return (
    <>
      <Rules
        rules={rules()}
        repositories={repositories}
        people={(found?.people ?? []).map((person) => ({ value: person.login, avatar: person.avatar }))}
      />
      <Markers markers={markers()} repositories={repositories} />
      <Trackers trackers={publicTrackers()} repositories={repositories} />
      <Pins pins={pins()} markers={markers()} repositories={repositories} />
    </>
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
            What the agent always does in a repository, which review requests it picks up by itself, and what you hear about your own pull requests.
          </p>
        </div>
      </div>
      <Suspense fallback={<TableSkeleton />}>
        <List />
      </Suspense>
    </Shell>
  );
}
