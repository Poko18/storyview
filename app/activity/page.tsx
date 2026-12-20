import { connection } from "next/server";
import { Suspense } from "react";
import { Activity } from "@/components/activity/activity";
import { RefreshButton } from "@/components/dashboard/refresh-button";
import { Shell } from "@/components/dashboard/shell";
import { TopBar } from "@/components/dashboard/top-bar";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Bone } from "@/components/dashboard/skeletons";
import { compact } from "@/lib/activity";
import { explain, orgActivity, token } from "@/lib/github";
import { activeSprint } from "@/lib/jira";
import { trackerForOwner } from "@/lib/trackers";

type Params = Promise<{ org?: string | string[]; tab?: string | string[] }>;

async function Loaded({ searchParams }: { searchParams: Params }) {
  const { org, tab } = await searchParams;
  await connection();
  const personal = token();
  const picked = typeof org === "string" ? org : undefined;
  const data = personal
    ? await orgActivity(personal, picked).catch(explain)
    : new Error("Run `gh auth login`, or set GITHUB_TOKEN, to load your pull requests.");

  // The active sprint of the board that covers this organization, for the Sprint zoom. Without it, no Sprint zoom.
  const tracker = data instanceof Error ? undefined : trackerForOwner(picked);
  const sprint = tracker ? await activeSprint(tracker).catch(() => undefined) : undefined;

  if (data instanceof Error)
    return (
      <p role="alert" className="rounded-3xl border border-border bg-surface p-8 text-muted-foreground">
        {data.message}
      </p>
    );

  return (
    <Activity
      key={picked}
      org={picked}
      where={data.where}
      truncated={data.truncated}
      tab={tab}
      data={compact(data.events, data.me, new Date(), sprint)}
    />
  );
}

export default function ActivityPage({ searchParams }: { searchParams: Params }) {
  return (
    <Shell sidebar={<Sidebar />}>
      <TopBar page="Activity" />
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-medium tracking-tight">Activity</h1>
          <p className="text-lg text-muted-foreground">What happened on the pull requests of your organizations</p>
        </div>
        <RefreshButton />
      </div>
      <div className="flex flex-col gap-6 transition-opacity group-aria-busy/main:opacity-50">
        <Suspense
          fallback={
            <div role="status" className="flex flex-col gap-4 rounded-3xl border border-border bg-surface p-8">
              <p className="text-muted-foreground">
                Reading three months of pull requests from GitHub. The first time takes a minute or two.
              </p>
              <Bone className="h-80 w-full" />
            </div>
          }
        >
          <Loaded searchParams={searchParams} />
        </Suspense>
      </div>
    </Shell>
  );
}
