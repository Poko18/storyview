import { connection } from "next/server";
import { cache, Suspense } from "react";
import { outcomes } from "@/components/dashboard/data";
import { FindingsCard } from "@/components/dashboard/findings-card";
import { Heatmap } from "@/components/dashboard/heatmap";
import { ReviewsTable } from "@/components/dashboard/reviews-table";
import { TopBar } from "@/components/dashboard/top-bar";
import { Shell } from "@/components/dashboard/shell";
import { Sidebar } from "@/components/dashboard/sidebar";
import { RefreshButton } from "@/components/dashboard/refresh-button";
import { Bone, NumbersSkeleton, TableSkeleton } from "@/components/dashboard/skeletons";
import { withAgent } from "@/lib/agent";
import { groupPattern, staleDays } from "@/lib/db";
import { groupRegex, withGroups } from "@/lib/groups";
import { withHidden } from "@/lib/hidden";
import { withTickets, within } from "@/lib/jira";
import { withMarkers } from "@/lib/markers";
import { explain, calendar, numbers, openedOn, ownerOf, pullViews, token, viewer } from "@/lib/github";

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
  const picked = ownerOf(logins, org);
  return {
    personal,
    owners: picked ? [picked] : logins,
    everywhere: !picked,
    me: me.login,
    // The moment of this request, for what counts as stale.
    now: Date.now(),
    where: picked || `your ${logins.length} accounts`,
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
    .then(async ({ personal, owners, where }) => ({
      where,
      ...(await numbers(personal, owners)),
    }))
    .catch(failure);

  if (data instanceof Error) return <Failed error={data} />;
  return (
    <FindingsCard
      title="Pull requests by outcome"
      note={
        <>
          Opened by anyone in <span className="text-foreground">{data.where}</span> in the last 12 months
        </>
      }
      categories={data.categories}
    >
      <Suspense fallback={<Bone className="h-48 w-full" />}>
        <Calendar searchParams={searchParams} />
      </Suspense>
    </FindingsCard>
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
  const { personal, owners, everywhere, me, opened, now } = where;
  // The sidebar's list of your own pull requests opens the table on them.
  const { show } = await searchParams;
  const views = await Promise.all([
    pullViews(personal, owners, everywhere),
    ...(opened ? [openedOn(personal, owners, opened.date)] : []),
  ]).catch(failure);

  if (views instanceof Error) return <Failed error={views} />;
  const shown = withMarkers(withHidden(withAgent(views.flat())));
  // Jira must not hold up the table: past five seconds it shows without tickets, and they come on a later load.
  const ticketed = await within(5000, withTickets(shown), {
    views: shown,
    problems: ["Jira did not answer within five seconds."],
  });
  const pattern = groupPattern();
  return (
    <ReviewsTable
      key={String(show)}
      me={me}
      opened={opened}
      start={show === "mine" ? "mine" : undefined}
      views={withGroups(ticketed.views, pattern)}
      grouped={Boolean(groupRegex(pattern))}
      problems={ticketed.problems}
      stale={{ days: staleDays(), now }}
    />
  );
}

export default function Home({ searchParams }: { searchParams: Params }) {
  return (
    <Shell sidebar={<Sidebar />}>
      <TopBar page="Reviews" />
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-medium tracking-tight">Reviews</h1>
          <p className="text-lg text-muted-foreground">Pull requests across your GitHub organizations</p>
        </div>
        <RefreshButton />
      </div>
      <div className="flex flex-col gap-6 transition-opacity group-aria-busy/main:opacity-50">
        <Suspense fallback={<NumbersSkeleton />}>
          <Numbers searchParams={searchParams} />
        </Suspense>
        <Suspense fallback={<TableSkeleton />}>
          <Pulls searchParams={searchParams} />
        </Suspense>
      </div>
    </Shell>
  );
}
