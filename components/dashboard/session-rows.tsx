"use client";

import { Button } from "@ui-sdk/react/button";
import { Checkbox, CheckboxGroup, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { deleteWorktree, stopReview } from "@/app/actions";
import type { Target } from "@/lib/agents";
import type { Verdict } from "@/lib/github";
import { agentStates, verdicts } from "./data";
import { AgentMark, Swatch } from "./swatch";
import { Toolbar, type Picked } from "./toolbar";

type Row = Target & {
  state: string;
  title?: string;
  verdict?: Verdict;
  model?: string;
  reviewed?: string;
  reviewedAt?: string;
  place: string;
};

const open = (row: Row) => ["working", "asking", "background", "waiting"].includes(row.state);
const states = ["working", "asking", "background", "waiting", "ended", "none"];
const presets: { id: string; label: string; picked: Picked }[] = [
  { id: "all", label: "All", picked: {} },
  { id: "open", label: "Open", picked: { state: ["working", "asking", "background", "waiting"] } },
  { id: "working", label: "At work", picked: { state: ["working"] } },
  { id: "ended", label: "Ended", picked: { state: ["ended", "none"] } },
];
const sorts: Record<string, { label: string; of: (row: Row) => string; down?: boolean }> = {
  pull: { label: "Pull request", of: (row) => `${row.repository} ${String(row.number).padStart(9, "0")}` },
  verdict: { label: "Status", of: (row) => String(Object.keys(verdicts).indexOf(row.verdict ?? "")) },
  state: { label: "Session", of: (row) => String(states.indexOf(row.state)) },
  model: { label: "Model", of: (row) => row.model ?? "" },
  reviewed: { label: "Reviewed", of: (row) => row.reviewedAt ?? "", down: true },
};

function SessionRows({ rows: all }: { rows: Row[] }) {
  const router = useRouter();
  // The organization picked in the sidebar narrows this list too.
  const org = useSearchParams().get("org")?.toLowerCase();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Picked>({});
  const [sort, setSort] = useState("pull");
  const [checked, setChecked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const inOrg = all.filter((row) => !org || row.owner.toLowerCase() === org);
  const fields: Record<string, (row: Row) => string> = {
    state: (row) => row.state,
    verdict: (row) => row.verdict ?? "",
    repository: (row) => row.repository,
    model: (row) => row.model ?? "",
  };
  const found = (field: string) => [...new Set(inOrg.map(fields[field]).filter(Boolean))].toSorted();
  const groups = [
    {
      field: "verdict",
      label: "Status",
      options: found("verdict").map((verdict): [string, string] => [verdict, verdicts[verdict as Verdict].label]),
    },
    {
      field: "state",
      label: "Session",
      options: states.map((state): [string, string] => [state, agentStates[state].label]),
    },
    {
      field: "repository",
      label: "Repository",
      options: found("repository").map((name): [string, string] => [name, name]),
    },
    { field: "model", label: "Model", options: found("model").map((name): [string, string] => [name, name]) },
  ].filter((group) => group.options.length);
  const needle = query.trim().toLowerCase();
  const matching = (chosen: Picked) =>
    inOrg
      .filter(
        (row) =>
          `${row.title ?? ""} ${row.owner}/${row.repository} #${row.number} ${row.model ?? ""}`
            .toLowerCase()
            .includes(needle) &&
          Object.entries(chosen).every(([field, values]) => !values.length || values.includes(fields[field](row))),
      )
      .toSorted((a, b) => sorts[sort].of(a).localeCompare(sorts[sort].of(b)) * (sorts[sort].down ? -1 : 1));
  const rows = matching(picked);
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
      <Toolbar
        noun="sessions"
        placeholder="Search or filter by title, session, repository, model…"
        groups={groups}
        picked={picked}
        onPick={setPicked}
        query={query}
        onQuery={setQuery}
        sorts={Object.fromEntries(Object.entries(sorts).map(([value, option]) => [value, option.label]))}
        sort={sort}
        onSort={setSort}
        presets={presets.map((preset) => ({ ...preset, count: matching(preset.picked).length }))}
      />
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
              {["Pull request", "Status", "Session", "Model", "Reviewed", ""].map((label, index) => (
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
                    {row.title ?? `${row.repository} #${row.number}`}
                  </Link>
                  <span title={row.place} className="block truncate text-sm text-subtle-foreground">
                    {row.title ? `${row.owner}/${row.repository} #${row.number}` : row.owner}
                  </span>
                </td>
                <td className="px-4 whitespace-nowrap">
                  {row.verdict ? (
                    <span className="flex items-center gap-2">
                      <Swatch className={verdicts[row.verdict].swatch} />
                      {verdicts[row.verdict].label}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-4 whitespace-nowrap">
                  <span className="flex items-center gap-2">
                    <AgentMark state={row.state} />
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
