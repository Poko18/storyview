import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Suspense } from "react";
import { CommandPalette } from "@/components/dashboard/command-palette";
import { ranges } from "@/components/dashboard/data";
import { FindingsCard } from "@/components/dashboard/findings-card";
import { ReviewsTable } from "@/components/dashboard/reviews-table";
import { Shell } from "@/components/dashboard/shell";
import { Sidebar } from "@/components/dashboard/sidebar";
import { StatCards } from "@/components/dashboard/stat-cards";
import { dashboard, token, viewer } from "@/lib/github";

const views = ["Activity", "Findings", "Repositories", "Reviewers", "Rules"];

type Params = Promise<Record<string, string | string[] | undefined>>;

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-4xl font-medium tracking-tight">Reviews</h1>
      <p className="text-lg text-muted-foreground">{children}</p>
    </div>
  );
}

async function load(searchParams: Params) {
  const { org, range } = await searchParams;
  const personal = token();
  if (!personal) return "Set GITHUB_TOKEN to load your pull requests. See README.";

  try {
    const logins = (await viewer(personal)).owners.map((owner) => owner.login);
    // Only owners GitHub listed for this token reach the search query.
    const owners = typeof org === "string" && logins.includes(org) ? [org] : logins;
    const months = typeof range === "string" && ranges.includes(range) ? Number(range) : 12;
    return { months, ...(await dashboard(personal, owners, months)) };
  } catch (error) {
    return error instanceof Error ? error.message : "GitHub request failed.";
  }
}

async function Dashboard({ searchParams }: { searchParams: Params }) {
  const data = await load(searchParams);
  if (typeof data === "string") return <Heading>{data}</Heading>;
  const [, merged, awaiting] = data.stats;

  return (
    <>
      <Heading>
        {awaiting.value} awaiting review · {merged.value} merged in the last 4 weeks
      </Heading>
      <Tabs defaultValue="Activity">
        <TabsList aria-label="Review sections">
          {views.map((view) => (
            <TabsTab key={view} value={view}>
              {view}
            </TabsTab>
          ))}
        </TabsList>
        <TabsPanel value="Activity" className="flex flex-col gap-6 pt-6">
          <StatCards stats={data.stats} />
          <FindingsCard categories={data.categories} months={data.months} />
          <ReviewsTable pulls={data.pulls} />
        </TabsPanel>
        {views.slice(1).map((view) => (
          <TabsPanel key={view} value={view} className="py-16 text-center text-muted-foreground">
            {view} will appear here.
          </TabsPanel>
        ))}
      </Tabs>
    </>
  );
}

export default function Home({ searchParams }: { searchParams: Params }) {
  return (
    <Shell sidebar={<Sidebar />}>
      <header className="flex items-center justify-between">
        <nav aria-label="Breadcrumb">
          <ol className="flex h-11 items-center gap-3 rounded-full border border-border px-5 text-muted-foreground">
            <li>Workspace</li>
            <li aria-hidden="true" className="text-ink-500">
              /
            </li>
            <li aria-current="page" className="text-foreground">
              Reviews
            </li>
          </ol>
        </nav>
        <CommandPalette />
      </header>
      <Suspense fallback={<Heading>Loading pull requests…</Heading>}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </Shell>
  );
}
