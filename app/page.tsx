import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { Requests } from "@/components/dashboard/requests";
import { CommandPalette } from "@/components/dashboard/command-palette";
import { outcomes } from "@/components/dashboard/data";
import { FindingsCard } from "@/components/dashboard/findings-card";
import { Heatmap } from "@/components/dashboard/heatmap";
import { ReviewsTable } from "@/components/dashboard/reviews-table";
import { OrgCrumb } from "@/components/dashboard/org-crumb";
import { Shell } from "@/components/dashboard/shell";
import { Sidebar } from "@/components/dashboard/sidebar";
import { RefreshButton } from "@/components/dashboard/refresh-button";
import { Bone, NumbersSkeleton, TableSkeleton } from "@/components/dashboard/skeletons";
import { StatCards } from "@/components/dashboard/stat-cards";
import { running } from "@/lib/agent";
import { reviewed } from "@/lib/db";
import { explain, calendar, numbers, openedOn, pullViews, token, viewer } from "@/lib/github";

const views = ["Activity", "Findings", "Repositories", "Reviewers", "Rules"];

type Params = Promise<Record<string, string | string[] | undefined>>;

// Both sections read the same request, so the scope is worked out once.
const scope = cache(async (searchParams: Params) => {
  const { org, day, outcome } = await searchParams;
  // The token is asked for per request: it reads the clock, which a prerender must not.
  await connection();
  const personal = token();
  if (!personal) throw new Error("Run `gh auth login`, or set GITHUB_TOKEN, to load your pull requests.");

  const me = await viewer(personal);
  const logins = me.owners.map((owner) => owner.login);
  // Only owners GitHub listed for this token reach the search query.
  const picked = typeof org === "string" && logins.includes(org);
  return {
    personal,
    owners: picked ? [org] : logins,
    everywhere: !picked,
    me: me.login,
    where: picked ? org : `your ${logins.length} accounts`,
    // A day the heatmap was clicked on. Both values are checked before they reach the search query.
    opened:
      typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)
        ? { date: day, outcome: outcomes.find((item) => item.label === outcome)?.label }
        : undefined,
  };
});

const failure = explain;

function Failed({ error }: { error: Error }) {
  return (
    <p role="alert" className="rounded-3xl border border-border bg-surface p-8 text-muted-foreground">
      {error.message}
    </p>
  );
}

async function Numbers({ searchParams }: { searchParams: Params }) {
  const data = await scope(searchParams)
    .then(async ({ personal, owners, everywhere, where }) => ({
      where,
      ...(await numbers(personal, owners, everywhere)),
    }))
    .catch(failure);

  if (data instanceof Error) return <Failed error={data} />;
  return (
    <>
      <StatCards stats={data.stats} />
      <FindingsCard categories={data.categories} where={data.where}>
        <Suspense fallback={<Bone className="h-48 w-full" />}>
          <Calendar searchParams={searchParams} />
        </Suspense>
      </FindingsCard>
    </>
  );
}

async function Calendar({ searchParams }: { searchParams: Params }) {
  // When the scope itself fails, the numbers section says so once for the whole page.
  const where = await scope(searchParams).catch(failure);
  if (where instanceof Error) return null;
  const days = await calendar(where.personal, where.owners).catch(failure);

  return days instanceof Error ? <Failed error={days} /> : <Heatmap days={days} />;
}

async function Pulls({ searchParams }: { searchParams: Params }) {
  const where = await scope(searchParams).catch(failure);
  if (where instanceof Error) return null;
  const { personal, owners, everywhere, me, opened } = where;
  const views = await Promise.all([
    pullViews(personal, owners, everywhere),
    ...(opened ? [openedOn(personal, owners, opened.date)] : []),
  ]).catch(failure);

  if (views instanceof Error) return <Failed error={views} />;
  // The agent's part is local and changes without GitHub knowing, so it is read on every request.
  const done = new Map(reviewed().map((row) => [row.pull, row]));
  const withAgent = views.flat().map((view) => ({
    ...view,
    rows: view.rows.map((row) => {
      const [owner, repository] = row.repository.split("/");
      const last = done.get(`${row.repository.toLowerCase()}#${row.number}`);
      return {
        ...row,
        agent: running({ owner, repository, number: row.number })
          ? ("working" as const)
          : !last
            ? undefined
            : last.sentAt && last.sentAt >= last.reviewedAt
              ? ("sent" as const)
              : ("reviewed" as const),
      };
    }),
  }));
  return <ReviewsTable me={me} opened={opened} views={withAgent} />;
}

export default function Home({ searchParams }: { searchParams: Params }) {
  return (
    <Shell sidebar={<Sidebar />}>
      <header className="flex items-center justify-between">
        <nav aria-label="Breadcrumb">
          <ol className="flex h-11 items-center gap-3 rounded-full border border-border px-5 text-muted-foreground">
            <li>
              <Suspense fallback="All organizations">
                <OrgCrumb />
              </Suspense>
            </li>
            <li aria-hidden="true" className="text-ink-500">
              /
            </li>
            <li aria-current="page" className="text-foreground">
              Reviews
            </li>
          </ol>
        </nav>
        <div className="flex items-center gap-3">
          <CommandPalette />
          <Requests />
        </div>
      </header>
      <div className="flex items-end justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-medium tracking-tight">Reviews</h1>
          <p className="text-lg text-muted-foreground">Pull requests across your GitHub organizations</p>
        </div>
        <RefreshButton />
      </div>
      <Tabs defaultValue="Activity">
        <TabsList aria-label="Review sections">
          {views.map((view) => (
            <TabsTab key={view} value={view}>
              {view}
            </TabsTab>
          ))}
        </TabsList>
        <TabsPanel
          value="Activity"
          className="flex flex-col gap-6 pt-6 transition-opacity group-aria-busy/main:opacity-50"
        >
          <Suspense fallback={<NumbersSkeleton />}>
            <Numbers searchParams={searchParams} />
          </Suspense>
          <Suspense fallback={<TableSkeleton />}>
            <Pulls searchParams={searchParams} />
          </Suspense>
        </TabsPanel>
        {views.slice(1).map((view) => (
          <TabsPanel key={view} value={view} className="py-16 text-center text-muted-foreground">
            {view} will appear here.
          </TabsPanel>
        ))}
      </Tabs>
    </Shell>
  );
}
