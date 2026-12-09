import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Activity } from "@/components/dashboard/activity";
import { checks, verdicts } from "@/components/dashboard/data";
import { RefreshButton } from "@/components/dashboard/refresh-button";
import { Requests } from "@/components/dashboard/requests";
import { Shell } from "@/components/dashboard/shell";
import { Sidebar } from "@/components/dashboard/sidebar";
import { TableSkeleton } from "@/components/dashboard/skeletons";
import { Swatch } from "@/components/dashboard/swatch";
import { explain, feed, pullViews, token, viewer, type PullRequest } from "@/lib/github";

type Params = Promise<{ org?: string | string[] }>;

// What holds each of your open pull requests, most pressing first. A draft is only ever a draft: it is
// not waiting on anyone. Any other pull request is in the first group that fits.
const holds: { label: string; note: string; swatch: string; has: (row: PullRequest) => boolean }[] = [
  { label: "Has conflicts", note: "Rebase or merge the base branch.", swatch: "bg-coral", has: (row) => row.conflict },
  {
    label: "Checks failing",
    note: "Fix the build or the tests.",
    swatch: "bg-coral",
    has: (row) => row.checks === "failing",
  },
  {
    label: "Changes requested",
    note: "A reviewer asked for changes.",
    swatch: "bg-amber",
    has: (row) => row.verdict === "changes",
  },
  {
    label: "Open threads",
    note: "Comments wait for your answer.",
    swatch: "bg-amber",
    has: (row) => row.unresolved > 0,
  },
  {
    label: "Ready to merge",
    note: "Approved, nothing open.",
    swatch: "bg-mint",
    has: (row) => row.verdict === "approved",
  },
  {
    label: "No reviewer asked",
    note: "Nobody was asked to review.",
    swatch: "bg-sun",
    has: (row) => row.reviewers.length === 0,
  },
  {
    label: "Waiting for review",
    note: "The reviewers have it.",
    swatch: "bg-iris",
    has: () => true,
  },
  { label: "Draft", note: "Not yet marked ready.", swatch: "bg-ink-400", has: (row) => row.verdict === "draft" },
];

async function Overview({ searchParams }: { searchParams: Params }) {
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
        return { me: me.login, mine: views.find((view) => view.id === "mine")?.rows ?? [], events };
      })().catch(explain)
    : new Error("Run `gh auth login`, or set GITHUB_TOKEN, to load your pull requests.");

  if (data instanceof Error)
    return (
      <p role="alert" className="rounded-3xl border border-border bg-surface p-8 text-muted-foreground">
        {data.message}
      </p>
    );

  const groups = holds
    .map((hold, index) => ({
      ...hold,
      rows: data.mine.filter(
        (row) => (row.verdict === "draft" ? holds.length - 1 : holds.findIndex((other) => other.has(row))) === index,
      ),
    }))
    .filter((group) => group.rows.length);
  const now = new Date();
  const dayOf = (at: string) => {
    const yesterday = new Date(now.getTime() - 86_400_000).toDateString() === new Date(at).toDateString();
    const date = new Date(at).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
    return new Date(at).toDateString() === now.toDateString() ? "Today" : yesterday ? `Yesterday, ${date}` : date;
  };

  return (
    <>
      <section aria-label="Your pull requests" className="flex flex-col gap-4">
        <h2 className="text-xl font-medium">
          Your open pull requests <span className="text-muted-foreground">{data.mine.length}</span>
        </h2>
        {groups.length === 0 && <p className="text-muted-foreground">You have no open pull requests.</p>}
        <div className="@container">
          <div className="grid items-start gap-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
            {groups.map((group) => (
              <article key={group.label} className="flex flex-col rounded-3xl border border-border bg-surface">
                <header className="flex items-center gap-3 px-6 pt-5 pb-3">
                  <Swatch className={group.swatch} />
                  <h3 className="font-medium">{group.label}</h3>
                  <span className="text-muted-foreground tabular-nums">{group.rows.length}</span>
                  <span className="ml-auto text-sm text-subtle-foreground">{group.note}</span>
                </header>
                <ul className="max-h-80 divide-y divide-border overflow-y-auto border-t border-border">
                  {group.rows.map((row) => (
                    <li key={row.id}>
                      <Link
                        href={`/pulls/${row.repository}/${row.number}`}
                        className="flex flex-col gap-1 px-6 py-3 hover:bg-ink-800"
                      >
                        <span className="truncate">{row.title}</span>
                        <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                          {row.repository.split("/")[1]} #{row.number}
                          <span className="flex items-center gap-1.5">
                            <Swatch className={checks[row.checks].swatch} />
                            {checks[row.checks].label}
                          </span>
                          <span>{verdicts[row.verdict].label}</span>
                          {row.unresolved > 0 && (
                            <span>
                              {row.unresolved} open {row.unresolved === 1 ? "thread" : "threads"}
                            </span>
                          )}
                          <span className="ml-auto text-subtle-foreground">{row.updated}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>
      <Activity
        me={data.me}
        now={now.toISOString()}
        events={data.events.map((event) => ({
          ...event,
          day: dayOf(event.at),
          when: new Date(event.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
        }))}
      />
    </>
  );
}

export default function OverviewPage({ searchParams }: { searchParams: Params }) {
  return (
    <Shell sidebar={<Sidebar />}>
      <div className="flex items-end justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-medium tracking-tight">Overview</h1>
          <p className="text-lg text-muted-foreground">
            What holds your pull requests, and what happened on the ones you are part of.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Requests />
          <RefreshButton />
        </div>
      </div>
      <Suspense fallback={<TableSkeleton />}>
        <Overview searchParams={searchParams} />
      </Suspense>
    </Shell>
  );
}
