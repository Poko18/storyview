import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { askAgyLimits, askCodexLimits, askLimits } from "@/app/actions";
import { Limits } from "@/components/dashboard/limits";
import { Shell } from "@/components/dashboard/shell";
import { TopBar } from "@/components/dashboard/top-bar";
import { Sidebar } from "@/components/dashboard/sidebar";
import { TableSkeleton } from "@/components/dashboard/skeletons";
import { countMissing } from "@/lib/agent";
import { pullPage, pullShort } from "@/lib/agents";
import { cost, limits, used, type Tokens, type Used } from "@/lib/usage";

const DAY = 86_400_000;
const count = (value: number) =>
  value >= 1e6 ? `${(value / 1e6).toFixed(1)}M` : value >= 1e3 ? `${(value / 1e3).toFixed(1)}k` : String(value);
const dollars = (value: number | null) =>
  value === null ? "—" : value > 0 && value < 0.01 ? "<$0.01" : `$${value.toFixed(2)}`;
const cached = (row: Tokens) => row.write5m + row.write1h + row.read;

// The cost of rows together. A model with no known price leaves it out, and that is said on the page.
const total = (rows: Used[]) => rows.reduce((sum, row) => sum + (cost(row.model, row) ?? 0), 0);

function Numbers({ rows }: { rows: Used[] }) {
  const since = (days: number) => rows.filter((row) => Date.parse(row.at) > Date.now() - days * DAY);
  // Scans and repairs are counted too, under a branch instead of a number.
  const reviews = rows.filter((row) => row.pull.includes("#"));
  const pulls = new Set(reviews.map((row) => row.pull)).size;
  const stats = [
    {
      label: "Last 7 days",
      value: dollars(total(since(7))),
      note: `${new Set(since(7).map((row) => row.session)).size} sessions`,
    },
    {
      label: "Last 30 days",
      value: dollars(total(since(30))),
      note: `${new Set(since(30).map((row) => row.session)).size} sessions`,
    },
    {
      label: "All time",
      value: dollars(total(rows)),
      note: `${new Set(rows.map((row) => row.session)).size} sessions`,
    },
    {
      label: "Per pull request",
      value: dollars(pulls ? total(reviews) / pulls : null),
      note: `${pulls} ${pulls === 1 ? "pull request" : "pull requests"} reviewed`,
    },
  ];
  return (
    <dl className="grid shrink-0 grid-cols-2 divide-x divide-border overflow-hidden rounded-3xl border border-border bg-surface @4xl:grid-cols-4">
      {stats.map((stat) => (
        <div key={stat.label} className="flex flex-col gap-2 p-6">
          <dt className="text-muted-foreground">{stat.label}</dt>
          <dd className="text-3xl font-medium tabular-nums">{stat.value}</dd>
          <dd className="text-sm text-subtle-foreground">{stat.note}</dd>
        </div>
      ))}
    </dl>
  );
}

function Table({ caption, head, rows }: { caption: string; head: string[]; rows: React.ReactNode[][] }) {
  return (
    <section aria-label={caption} className="shrink-0 overflow-hidden rounded-3xl border border-border bg-surface">
      <h2 className="px-8 py-6 text-xl font-medium">{caption}</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-base">
          <thead>
            <tr className="border-y border-border text-muted-foreground">
              {head.map((label, index) => (
                <th
                  key={label}
                  className={`h-14 px-4 font-normal whitespace-nowrap first:pl-8 last:pr-8 ${index ? "text-right" : ""}`}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((cells, row) => (
              <tr key={row} className="hover:bg-ink-800">
                {cells.map((cell, index) => (
                  <td
                    key={index}
                    className={`h-14 px-4 whitespace-nowrap tabular-nums first:pl-8 last:pr-8 ${index ? "text-right text-muted-foreground" : ""}`}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

async function Usage() {
  // Read from this machine on every visit.
  await connection();
  await countMissing().catch(() => {});
  const rows = used();
  const now = new Date().getTime();
  const left = (
    <div className="@container flex flex-col gap-6">
      <Limits provider="claude" rows={limits("claude")} now={now} check={askLimits} />
      <Limits provider="antigravity" rows={limits("antigravity")} now={now} check={askAgyLimits} />
      <Limits provider="codex" rows={limits("codex")} now={now} check={askCodexLimits} />
    </div>
  );
  if (!rows.length)
    return (
      <>
        {left}
        <p className="rounded-3xl border border-border bg-surface p-8 text-muted-foreground">
          No agent session has been counted yet. Usage appears here after the first review.
        </p>
      </>
    );

  const models = [...Map.groupBy(rows, (row) => row.model)].map(([model, of]) => {
    const sum = (key: keyof Tokens) => of.reduce((all, row) => all + row[key], 0);
    return [
      model,
      String(of.length),
      count(sum("input")),
      count(sum("output")),
      count(sum("write5m") + sum("write1h")),
      count(sum("read")),
      cost(model, of[0]) === null ? "no price" : dollars(total(of)),
    ];
  });
  const unpriced = rows.some((row) => cost(row.model, row) === null);

  return (
    <>
      {left}
      <div className="@container">
        <Numbers rows={rows} />
      </div>
      <p className="text-sm text-muted-foreground">
        The cost is what these tokens would cost at API list prices. On a subscription you are not billed per token, so
        read it as a measure of how much was used.
        {unpriced && " A model with no known price is left out of the totals."}
      </p>
      <Table
        caption="By model"
        head={["Model", "Sessions", "Input", "Output", "Cache written", "Cache read", "Cost"]}
        rows={models}
      />
      <Table
        caption="By session"
        head={["Pull request or scan", "Model", "When", "Input", "Output", "Cached", "Cost"]}
        rows={rows.map((row) => [
          <Link
            key="pull"
            href={row.pull.includes("#") ? pullPage(row.pull) : "/findings"}
            className="text-foreground hover:underline"
          >
            {pullShort(row.pull)}
          </Link>,
          row.model,
          new Date(row.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }),
          count(row.input),
          count(row.output),
          count(cached(row)),
          dollars(cost(row.model, row)),
        ])}
      />
    </>
  );
}

export default function UsagePage() {
  return (
    <Shell sidebar={<Sidebar />}>
      <TopBar page="Usage" />
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-medium tracking-tight">Usage</h1>
          <p className="text-lg text-muted-foreground">Tokens and cost of every agent session on this machine.</p>
        </div>
      </div>
      <Suspense fallback={<TableSkeleton />}>
        <Usage />
      </Suspense>
    </Shell>
  );
}
