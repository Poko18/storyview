import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { CommandPalette } from "@/components/dashboard/command-palette";
import { FindingsCard } from "@/components/dashboard/findings-card";
import { ReviewsTable } from "@/components/dashboard/reviews-table";
import { Shell } from "@/components/dashboard/shell";
import { Sidebar } from "@/components/dashboard/sidebar";
import { StatCards } from "@/components/dashboard/stat-cards";

const views = ["Activity", "Findings", "Repositories", "Reviewers", "Rules"];

export default function Home() {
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

      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-medium tracking-tight">Reviews</h1>
        <p className="text-lg text-muted-foreground">1,284 reviews · 8,138 findings · 2.1m median time to review</p>
      </div>

      <Tabs defaultValue="Activity">
        <TabsList aria-label="Review sections">
          {views.map((view) => (
            <TabsTab key={view} value={view}>
              {view}
            </TabsTab>
          ))}
        </TabsList>
        <TabsPanel value="Activity" className="flex flex-col gap-6 pt-6">
          <StatCards />
          <FindingsCard />
          <ReviewsTable />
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
