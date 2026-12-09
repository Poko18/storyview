"use client";

import { Button } from "@ui-sdk/react/button";
import { Checkbox, CheckboxGroup, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Input } from "@ui-sdk/react/input";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { deleteWorktree, stopReview } from "@/app/actions";
import type { Target } from "@/lib/agents";
import { agentStates } from "./data";
import { Swatch } from "./swatch";

type Row = Target & { state: string; model?: string; reviewed?: string; place: string };

const open = (row: Row) => row.state === "working" || row.state === "waiting";
const filters: { id: string; label: string; has: (row: Row) => boolean }[] = [
  { id: "all", label: "All", has: () => true },
  { id: "open", label: "Open", has: open },
  { id: "working", label: "At work", has: (row) => row.state === "working" },
  { id: "ended", label: "Ended", has: (row) => !open(row) },
];

function SessionRows({ rows: all }: { rows: Row[] }) {
  const router = useRouter();
  // The organization picked in the sidebar narrows this list too.
  const org = useSearchParams().get("org")?.toLowerCase();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [checked, setChecked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const inOrg = all.filter((row) => !org || row.owner.toLowerCase() === org);
  const needle = query.trim().toLowerCase();
  const matching = (id: string) =>
    inOrg.filter(
      (row) =>
        filters.find((item) => item.id === id)!.has(row) &&
        `${row.owner}/${row.repository} #${row.number} ${row.model ?? ""}`.toLowerCase().includes(needle),
    );
  const rows = matching(filter);
  const marked = rows.filter((row) => checked.includes(row.place));
  const live = marked.filter(open);
  const idle = marked.filter((row) => !open(row));

  // One after the other: several worktrees of one clone must not be removed at the same moment.
  const act = async (action: (pull: Target) => Promise<{ error: string } | void>, targets: Row[]) => {
    setBusy(true);
    const problems = [];
    for (const row of targets) {
      const failed = await action(row).catch(() => ({ error: "The app did not answer." }));
      if (failed?.error) problems.push(`${row.repository} #${row.number}: ${failed.error}`);
    }
    setBusy(false);
    setProblem(problems.join("\n"));
    setChecked([]);
    router.refresh();
  };

  return (
    <CheckboxGroup
      aria-label="Selected sessions"
      allValues={rows.map((row) => row.place)}
      value={checked}
      onValueChange={(next) => setChecked(next as string[])}
    >
      <div className="flex flex-wrap items-center gap-3 px-8 py-6">
        <Input
          type="search"
          aria-label="Search sessions"
          placeholder="Search by repository, number or model…"
          className="min-w-64 flex-1"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <SegmentedControl aria-label="Quick filters" value={filter} onValueChange={(next) => setFilter(next ?? "all")}>
          <SegmentedControlIndicator />
          {filters.map((item) => (
            <SegmentedControlItem key={item.id} value={item.id}>
              {item.label}
              <span className="ml-2 text-subtle-foreground tabular-nums">{matching(item.id).length}</span>
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </div>
      {marked.length > 0 && (
        <p className="flex flex-wrap items-center gap-4 border-t border-border px-8 py-4 text-muted-foreground">
          {marked.length} selected
          {live.length > 0 && (
            <Button disabled={busy} onClick={() => act(stopReview, live)}>
              End {live.length === 1 ? "session" : `${live.length} sessions`}
            </Button>
          )}
          {idle.length > 0 && (
            <Button disabled={busy} onClick={() => act(deleteWorktree, idle)}>
              Delete {idle.length === 1 ? "worktree" : `${idle.length} worktrees`}
            </Button>
          )}
          {live.length > 0 && (
            <span className="text-sm text-subtle-foreground">
              A worktree can be deleted once its session has ended.
            </span>
          )}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-base">
          <caption className="sr-only">Agent sessions and worktrees</caption>
          <thead>
            <tr className="border-y border-border text-muted-foreground">
              <th className="w-14 pl-8">
                <Checkbox parent aria-label="Select all sessions">
                  <CheckboxIndicator />
                </Checkbox>
              </th>
              {["Pull request", "Session", "Model", "Reviewed", ""].map((label, index) => (
                <th
                  key={label}
                  className={`h-16 px-4 font-normal whitespace-nowrap ${index ? "border-l border-border" : ""}`}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.place} className="hover:bg-ink-800">
                <td className="h-16 pl-8">
                  <Checkbox value={row.place} aria-label={`Select ${row.repository} #${row.number}`}>
                    <CheckboxIndicator />
                  </Checkbox>
                </td>
                <td className="w-full max-w-0 min-w-48 px-4">
                  <Link
                    href={`/pulls/${row.owner}/${row.repository}/${row.number}`}
                    className="block truncate hover:underline"
                  >
                    {row.repository} #{row.number}
                  </Link>
                  <span title={row.place} className="block truncate text-sm text-subtle-foreground">
                    {row.owner}
                  </span>
                </td>
                <td className="px-4 whitespace-nowrap">
                  <span className="flex items-center gap-2">
                    <Swatch className={agentStates[row.state].swatch} />
                    {agentStates[row.state].label}
                  </span>
                </td>
                <td className="px-4 whitespace-nowrap text-muted-foreground">{row.model ?? "—"}</td>
                <td className="px-4 whitespace-nowrap text-muted-foreground">{row.reviewed ?? "—"}</td>
                <td className="px-4 pr-8 text-right whitespace-nowrap">
                  {open(row) ? (
                    <Button disabled={busy} onClick={() => act(stopReview, [row])}>
                      End session
                    </Button>
                  ) : (
                    <Button disabled={busy} onClick={() => act(deleteWorktree, [row])}>
                      Delete worktree
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && (
        <p className="p-8 text-center text-muted-foreground">
          {inOrg.length ? "No sessions match." : "No sessions or worktrees. A review with an agent makes one."}
        </p>
      )}
      {problem && (
        <p role="alert" className="border-t border-border px-8 py-4 text-sm whitespace-pre-wrap text-coral">
          {problem}
        </p>
      )}
    </CheckboxGroup>
  );
}

export { SessionRows };
