import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { RefreshButton } from "@/components/dashboard/refresh-button";
import { Shell } from "@/components/dashboard/shell";
import { ShippingCard } from "@/components/dashboard/shipping";
import { Sidebar } from "@/components/dashboard/sidebar";
import { TableSkeleton } from "@/components/dashboard/skeletons";
import { TopBar } from "@/components/dashboard/top-bar";
import { read } from "@/lib/db";
import { token } from "@/lib/github";
import { ticketsOf } from "@/lib/jira";
import { markers } from "@/lib/markers";
import { pins } from "@/lib/pins";
import { report, worthShowing } from "@/lib/shipping";
import { githubReads } from "@/lib/shipping-reads";
import { trackerFor } from "@/lib/trackers";

// A Storyview review of the pull request says how to test it.
function tested(repo: string, number: number) {
  const [owner, repository] = repo.split("/");
  try {
    return Boolean(JSON.parse(read({ owner, repository, number }, "review") ?? "{}").test?.length);
  } catch {
    return false;
  }
}

async function Cards() {
  // Read from this machine's database on every visit.
  await connection();
  const all = pins();
  if (!all.length)
    return (
      <p className="rounded-3xl border border-border bg-surface p-8 text-muted-foreground">
        No pins yet. Add one under <Link href="/rules" className="text-foreground hover:underline">Automations</Link>:
        the repository whose commits are pinned, and the file in another repository that pins them.
      </p>
    );
  const personal = token();
  if (!personal)
    return (
      <p role="alert" className="rounded-3xl border border-border bg-surface p-8 text-muted-foreground">
        Run `gh auth login`, or set GITHUB_TOKEN, to read the pins.
      </p>
    );
  const list = markers();
  const reports = await Promise.all(
    all.map((pin) => {
      const tracker = trackerFor(pin.source);
      return report(pin, githubReads(personal), { markers: list, tickets: tracker && ticketsOf(tracker), tested });
    }),
  );
  const shown = reports.filter(worthShowing);
  if (!shown.length)
    return (
      <p className="rounded-3xl border border-border bg-surface p-8 text-muted-foreground">
        Nothing to ship: no pin has a commit merged since it, and no pull request of the sprint is waiting.
      </p>
    );
  return shown.map((done) => <ShippingCard key={done.pin.id} report={done} />);
}

export default function ShippingPage() {
  return (
    <Shell sidebar={<Sidebar />}>
      <TopBar page="Not shipped yet" />
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-medium tracking-tight">Not shipped yet</h1>
          <p className="text-lg text-muted-foreground">
            What each pinned image holds, what merged since, and what the staging images carry
          </p>
        </div>
        <RefreshButton />
      </div>
      <div className="flex flex-col gap-6 transition-opacity group-aria-busy/main:opacity-50">
        <Suspense fallback={<TableSkeleton />}>
          <Cards />
        </Suspense>
      </div>
    </Shell>
  );
}
