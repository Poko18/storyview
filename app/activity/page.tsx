import { connection } from "next/server";
import { Suspense } from "react";
import { Activity } from "@/components/dashboard/activity";
import { RefreshButton } from "@/components/dashboard/refresh-button";
import { Requests } from "@/components/dashboard/requests";
import { Shell } from "@/components/dashboard/shell";
import { Sidebar } from "@/components/dashboard/sidebar";
import { NumbersSkeleton, TableSkeleton } from "@/components/dashboard/skeletons";
import { withAgent } from "@/lib/agent";
import { explain, feed, pullViews, token, viewer } from "@/lib/github";

type Params = Promise<{ org?: string | string[] }>;

const DAY = 86_400_000;
// The day of a moment on this machine's clock, as a key that sorts.
const dayKey = (at: Date) => at.toLocaleDateString("en-CA");

async function Loaded({ searchParams }: { searchParams: Params }) {
  const { org } = await searchParams;
  await connection();
  const personal = token();
  const data = personal
    ? await (async () => {
        const me = await viewer(personal);
        const logins = me.owners.map((owner) => owner.login);
        // Only owners GitHub listed for this token reach the search query.
        const picked = typeof org === "string" && logins.includes(org);
        const [views, events] = await Promise.all([
          pullViews(personal, picked ? [org] : logins, !picked),
          feed(personal, picked ? [org] : logins, !picked),
        ]);
        return { me: me.login, views: withAgent(views), events };
      })().catch(explain)
    : new Error("Run `gh auth login`, or set GITHUB_TOKEN, to load your pull requests.");

  if (data instanceof Error)
    return (
      <p role="alert" className="rounded-3xl border border-border bg-surface p-8 text-muted-foreground">
        {data.message}
      </p>
    );

  const now = new Date();
  const rows = (view: string) => data.views.find((item) => item.id === view)?.rows ?? [];
  const named = (at: Date) => {
    const date = at.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
    const back = Math.round((new Date(dayKey(now)).getTime() - new Date(dayKey(at)).getTime()) / DAY);
    return back === 0 ? "Today" : back === 1 ? `Yesterday, ${date}` : date;
  };

  return (
    <Activity
      me={data.me}
      now={now.toISOString()}
      days={Array.from({ length: 14 }, (_, index) => {
        // By the calendar, not by 24 hours: a day with a clock change is not that long.
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (13 - index));
        return { key: dayKey(day), label: day.toLocaleDateString("en-US", { month: "short", day: "numeric" }) };
      })}
      mine={rows("mine")}
      review={rows("review")}
      recent={rows("recent")}
      events={data.events.map((event) => ({
        ...event,
        dayKey: dayKey(new Date(event.at)),
        day: named(new Date(event.at)),
        when: new Date(event.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
      }))}
    />
  );
}

export default function ActivityPage({ searchParams }: { searchParams: Params }) {
  return (
    <Shell sidebar={<Sidebar />}>
      <div className="flex items-end justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-medium tracking-tight">Activity</h1>
          <p className="text-lg text-muted-foreground">Where your pull requests stand, and what happened on them</p>
        </div>
        <div className="flex items-center gap-3">
          <Requests />
          <RefreshButton />
        </div>
      </div>
      <div className="flex flex-col gap-6 transition-opacity group-aria-busy/main:opacity-50">
        <Suspense
          fallback={
            <>
              <NumbersSkeleton />
              <TableSkeleton />
            </>
          }
        >
          <Loaded searchParams={searchParams} />
        </Suspense>
      </div>
    </Shell>
  );
}
