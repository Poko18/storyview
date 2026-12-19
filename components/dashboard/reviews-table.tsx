"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Button } from "@ui-sdk/react/button";
import { Checkbox, CheckboxGroup, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { createTooltipController, Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "lucide-react";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import type { PullRequest, View } from "@/lib/github";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { Start } from "@/components/review/start";
import { agentStates, checks, verdicts } from "./data";
import { PullState } from "./pull-state";
import { AgentMark, Swatch } from "./swatch";
import { Toolbar } from "./toolbar";
import { Listing } from "./use-param";

// A reviewer who has answered: what they said, and the ring around their avatar.
const answers: Record<string, { label: string; border: string }> = {
  APPROVED: { label: "approved", border: "border-mint" },
  CHANGES_REQUESTED: { label: "requested changes", border: "border-coral" },
  COMMENTED: { label: "commented", border: "border-ink-500" },
};

type Group = {
  field: string;
  label: string;
  options: [value: string, label: string][];
  of: (row: PullRequest) => string[];
};

const labels = (badges: Record<string, { label: string }>) =>
  Object.entries(badges).map(([value, badge]): [string, string] => [value, badge.label]);

const state = (row: PullRequest) => (row.verdict === "merged" || row.verdict === "closed" ? row.verdict : "open");

const fixedGroups: Group[] = [
  {
    field: "state",
    label: "State",
    options: [
      ["open", "Open"],
      ["ready", "Open, not a draft"],
      ["merged", "Merged"],
      ["closed", "Closed"],
    ],
    of: (row) => [state(row), ...(state(row) === "open" && row.verdict !== "draft" ? ["ready"] : [])],
  },
  { field: "verdict", label: "Verdict", options: labels(verdicts), of: (row) => [row.verdict] },
  { field: "checks", label: "Checks", options: labels(checks), of: (row) => [row.checks] },
  { field: "agent", label: "Agent", options: labels(agentStates), of: (row) => [row.agent ?? "none"] },
];

type Compare = (a: PullRequest, b: PullRequest) => number;
const text =
  (of: (row: PullRequest) => string): Compare =>
  (a, b) =>
    of(a).localeCompare(of(b));

// Each column sorts in the direction people expect first. A second click on its header reverses it.
const sorts: Record<string, { label: string; first: "ascending" | "descending"; compare: Compare }> = {
  author: { label: "Author", first: "ascending", compare: text((row) => row.author.login) },
  repository: { label: "Pull request", first: "ascending", compare: text((row) => `${row.repository} ${row.title}`) },
  reviewers: { label: "Reviewers", first: "descending", compare: (a, b) => b.reviewers.length - a.reviewers.length },
  verdict: { label: "Verdict", first: "ascending", compare: text((row) => verdicts[row.verdict].label) },
  agent: { label: "Agent", first: "descending", compare: text((row) => row.agent ?? "") },
  checks: { label: "Checks", first: "ascending", compare: text((row) => checks[row.checks].label) },
  threads: { label: "Threads", first: "descending", compare: (a, b) => b.unresolved - a.unresolved },
  updated: { label: "Updated", first: "descending", compare: (a, b) => b.updatedAt.localeCompare(a.updatedAt) },
};

type Sort = { key: string; reversed: boolean };
type Table = {
  sort: Sort;
  onSort: (key: string) => void;
  picked: Record<string, string[]>;
  onToggle: (field: string, value: string) => void;
};

const direction = (sort: Sort) =>
  sort.reversed === (sorts[sort.key].first === "ascending") ? "descending" : "ascending";

function SortHeader({ id, sort, onSort }: { id: string } & Pick<Table, "sort" | "onSort">) {
  const active = sort.key === id;
  const Arrow = !active ? ArrowUpDownIcon : direction(sort) === "ascending" ? ArrowUpIcon : ArrowDownIcon;

  return (
    <Button data-variant="cell" className="group/sort" onClick={() => onSort(id)}>
      {sorts[id].label}
      <Arrow
        aria-hidden="true"
        className={`size-3.5 ${active ? "text-foreground" : "opacity-0 group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100"}`}
      />
    </Button>
  );
}

function ReviewRows({ rows, me, sort, onSort, picked, onToggle }: { rows: PullRequest[]; me: string } & Table) {
  const [tooltip] = useState(() => createTooltipController<string>());
  const router = useRouter();
  const [checked, setChecked] = useState<string[]>([]);
  // The pull requests the dialog is open for: one from its row, or the checked ones.
  const [asked, setAsked] = useState<PullRequest[]>([]);
  const reviewable = (row: PullRequest) =>
    state(row) === "open" && !["working", "asking", "background"].includes(row.agent ?? "");
  const marked = rows.filter((row) => checked.includes(row.id) && reviewable(row));
  const own = rows
    .filter((row) => checked.includes(row.id) && state(row) === "open" && row.author.login === me)
    .map((row) => {
      const [owner, repository] = row.repository.split("/");
      return { owner, repository, number: row.number, draft: row.verdict === "draft" };
    });
  const filter = (field: string, value: string, label = value) => ({
    "data-variant": "cell",
    "aria-pressed": picked[field]?.includes(value) ?? false,
    onClick: () => onToggle(field, value),
    // One tooltip serves every cell.
    controller: tooltip,
    payload: `Filter by ${label}`,
  });

  return (
    <CheckboxGroup
      aria-label="Selected pull requests"
      allValues={rows.map((row) => row.id)}
      value={checked}
      onValueChange={(next) => setChecked(next as string[])}
    >
      {checked.length > 0 && (
        <p className="flex items-center gap-4 border-t border-border px-8 py-4 text-muted-foreground">
          {checked.length} selected
          <Button data-variant="primary" disabled={marked.length === 0} onClick={() => setAsked(marked)}>
            Review {marked.length} with an agent
          </Button>
          {own.length > 0 && <PullState pulls={own} />}
          {marked.length < checked.length && (
            <span className="text-sm text-subtle-foreground">
              {checked.length - marked.length} left out: closed, merged, or the agent is already at work.
            </span>
          )}
        </p>
      )}
      <table className="w-full text-left text-base">
        <caption className="sr-only">Pull requests</caption>
        <thead>
          <tr className="border-y border-border text-muted-foreground">
            <th className="w-14 pl-8">
              <Checkbox parent aria-label="Select all pull requests">
                <CheckboxIndicator />
              </Checkbox>
            </th>
            {Object.keys(sorts).map((id, index) => (
              <th
                key={id}
                aria-sort={sort.key === id ? direction(sort) : undefined}
                className={`h-16 px-4 font-normal whitespace-nowrap ${index ? "border-l border-border" : ""}`}
              >
                <SortHeader id={id} sort={sort} onSort={onSort} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-ink-800">
              <td className="h-16 pl-8">
                <Checkbox value={row.id} aria-label={`Select ${row.repository} #${row.number}`}>
                  <CheckboxIndicator />
                </Checkbox>
              </td>
              <td className="px-4">
                <TooltipTrigger
                  {...filter("author", row.author.login)}
                  render={<Button className="gap-3 whitespace-nowrap" />}
                >
                  <Avatar className="size-7">
                    {row.author.avatar && <AvatarImage src={row.author.avatar} alt="" />}
                    <AvatarFallback>{row.author.login[0].toUpperCase()}</AvatarFallback>
                  </Avatar>
                  {row.author.login}
                </TooltipTrigger>
              </td>
              <td className="w-full max-w-0 min-w-48 px-4">
                <Link
                  href={`/pulls/${row.repository}/${row.number}`}
                  className="block truncate hover:underline"
                  // With Command or Control held, the new tab is the pull request on GitHub.
                  onClick={(event) => {
                    if (!event.metaKey && !event.ctrlKey) return;
                    event.preventDefault();
                    window.open(`https://github.com/${row.repository}/pull/${row.number}`, "_blank", "noreferrer");
                  }}
                >
                  {row.title}
                </Link>
                <span className="block truncate text-sm text-subtle-foreground">
                  {row.repository} #{row.number}
                </span>
              </td>
              <td className="px-4">
                <span className="flex items-center whitespace-nowrap text-subtle-foreground">
                  {row.reviewers.map((reviewer) =>
                    reviewer.state === "PENDING" ? (
                      <TooltipTrigger
                        key={reviewer.login}
                        {...filter("reviewer", reviewer.login, `reviewer ${reviewer.login}`)}
                        aria-label={`Filter by reviewer ${reviewer.login}`}
                        render={<Button className="-mr-1.5" />}
                      >
                        <Avatar className="size-7 border-2 border-surface">
                          {reviewer.avatar && <AvatarImage src={reviewer.avatar} alt="" />}
                          <AvatarFallback>{reviewer.login[0].toUpperCase()}</AvatarFallback>
                        </Avatar>
                      </TooltipTrigger>
                    ) : (
                      <span
                        key={reviewer.login}
                        role="img"
                        aria-label={`${reviewer.login} ${answers[reviewer.state]?.label ?? "reviewed"}`}
                        title={`${reviewer.login} ${answers[reviewer.state]?.label ?? "reviewed"}`}
                        className="-mr-1.5"
                      >
                        <Avatar className={`size-7 border-2 ${answers[reviewer.state]?.border ?? "border-surface"}`}>
                          {reviewer.avatar && <AvatarImage src={reviewer.avatar} alt="" />}
                          <AvatarFallback>{reviewer.login[0].toUpperCase()}</AvatarFallback>
                        </Avatar>
                      </span>
                    ),
                  )}
                  {row.reviewers.length === 0 && "—"}
                </span>
              </td>
              <td className="px-4">
                <TooltipTrigger
                  {...filter("verdict", row.verdict, verdicts[row.verdict].label)}
                  render={<Button className="whitespace-nowrap" />}
                >
                  <Swatch square className={verdicts[row.verdict].swatch} />
                  {verdicts[row.verdict].label}
                </TooltipTrigger>
              </td>
              <td className="px-4">
                {row.agent || state(row) !== "open" ? (
                  <TooltipTrigger
                    {...filter("agent", row.agent ?? "none", agentStates[row.agent ?? "none"].label)}
                    render={<Button className="whitespace-nowrap" />}
                  >
                    <AgentMark state={row.agent ?? "none"} />
                    {agentStates[row.agent ?? "none"].label}
                  </TooltipTrigger>
                ) : (
                  <Button className="whitespace-nowrap" onClick={() => setAsked([row])}>
                    Review with agent
                  </Button>
                )}
              </td>
              <td className="px-4">
                <TooltipTrigger
                  {...filter("checks", row.checks, checks[row.checks].label)}
                  render={<Button className="whitespace-nowrap" />}
                >
                  <Swatch className={checks[row.checks].swatch} />
                  {checks[row.checks].label}
                </TooltipTrigger>
              </td>
              <td className="px-4 tabular-nums">
                {row.unresolved}
                <span className="text-subtle-foreground"> / {row.threads}</span>
              </td>
              <td className="px-4 whitespace-nowrap text-muted-foreground">{row.updated}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Tooltip controller={tooltip}>
        <TooltipContent<string>>{(state) => state.payload}</TooltipContent>
      </Tooltip>
      <Dialog open={asked.length > 0} onOpenChange={(open) => !open && setAsked([])}>
        <DialogBackdrop />
        <DialogContent data-variant="review">
          <DialogTitle className="sr-only">Review with an agent</DialogTitle>
          <Start
            pulls={asked.map((row) => ({
              owner: row.repository.split("/")[0],
              repository: row.repository.split("/")[1],
              number: row.number,
            }))}
            onStarted={(queued, together) => {
              // One review or one shared session is followed in its session. Separate runs show as "Agent at work" in the list.
              if (asked.length === 1 || (together && !queued))
                router.push(`/pulls/${asked[0].repository}/${asked[0].number}`);
              else router.refresh();
              setAsked([]);
              setChecked([]);
            }}
          />
        </DialogContent>
      </Dialog>
      {rows.length === 0 && <p className="p-8 text-center text-muted-foreground">No pull requests match.</p>}
    </CheckboxGroup>
  );
}

type Opened = { date: string; outcome?: string };

const dayKey = (opened?: Opened) => `${opened?.date} ${opened?.outcome}`;

const openedFilters = ({ date, outcome }: Opened): Record<string, string[]> => ({
  created: [date],
  // The heatmap counts drafts apart from open pull requests, so its Open square must not list them.
  ...(outcome === "Draft"
    ? { verdict: ["draft"] }
    : outcome
      ? { state: [outcome === "Open" ? "ready" : outcome.toLowerCase()] }
      : {}),
});

function ReviewsTable({ views, me, opened, start }: { views: View[]; me: string; opened?: Opened; start?: string }) {
  const [query, setQuery] = useState("");
  // One pool of everything loaded. The quick filters are ordinary filters on it.
  const pulls = [...new Map(views.flatMap((view) => view.rows).map((row) => [row.id, row])).values()];
  const awaitingMe = new Set(views.find((view) => view.id === "review")?.rows.map((row) => row.id));
  const recent = views.find((view) => view.id === "recent");
  const day = views.find((view) => view.id === "day");
  const presets: { id: string; label: string; picked: Record<string, string[]> }[] = [
    { id: "review", label: "Needs review", picked: { reviewer: [me], state: ["open"] } },
    { id: "reviewed", label: "Reviewed", picked: { agent: ["sent"], state: ["open"] } },
    { id: "mine", label: "Mine", picked: { author: [me], state: ["open"] } },
    { id: "all", label: "All", picked: {} },
  ];
  const [sort, setSort] = useState<Sort>({ key: "updated", reversed: false });
  const onSort = (key: string) => setSort({ key, reversed: sort.key === key && !sort.reversed });
  const { pending } = use(Listing);
  const router = useRouter();
  const [picked, setPicked] = useState(
    opened ? openedFilters(opened) : (presets.find((preset) => preset.id === start) ?? presets[0]).picked,
  );
  // A day picked or dropped on the heatmap arrives as a new `opened`, and sets the filters again.
  // Not when the table dropped the day itself: then the filters on screen are already the ones wanted.
  const [seen, setSeen] = useState(dayKey(opened));
  const [dropped, setDropped] = useState(false);
  if (seen !== dayKey(opened)) {
    setSeen(dayKey(opened));
    setDropped(false);
    if (opened) setPicked(openedFilters(opened));
    // The day was clicked off on the heatmap, which clears the filters.
    else if (!dropped) setPicked({});
  }
  const choose = (next: Record<string, string[]>) => {
    setPicked(next);
    if (!opened || next.created?.length) return;
    // The day filter is gone, so the day leaves the address too, and the heatmap drops its outline.
    const url = new URL(location.href);
    url.searchParams.delete("day");
    url.searchParams.delete("outcome");
    setDropped(true);
    router.replace(url.search || url.pathname, { scroll: false });
  };

  const onToggle = (field: string, value: string) => {
    const chosen = picked[field] ?? [];
    choose({
      ...picked,
      [field]: chosen.includes(value) ? chosen.filter((item) => item !== value) : [...chosen, value],
    });
  };
  const people = (field: string, label: string, of: (row: PullRequest) => string[]): Group => ({
    field,
    label,
    options: [...new Set(pulls.flatMap(of))].toSorted().map((login) => [login, login]),
    of,
  });
  const every: Group[] = [
    // A request to one of your teams counts as a request to you, and so does an agent review you have not sent.
    people("reviewer", "Requested reviewer", (row) => [
      ...row.reviewers.filter((reviewer) => reviewer.state === "PENDING").map((reviewer) => reviewer.login),
      ...(awaitingMe.has(row.id) || row.agent === "reviewed" ? [me] : []),
    ]),
    people("author", "Author", (row) => [row.author.login]),
    people("repository", "Repository", (row) => [row.repository]),
    {
      field: "created",
      label: "Opened",
      options: opened
        ? [
            [
              opened.date,
              new Date(opened.date).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
            ],
          ]
        : [],
      of: (row: PullRequest) => [row.createdAt.slice(0, 10)],
    },
    ...fixedGroups,
  ];
  // The menus leave out a group with nothing to pick. The filtering does not.
  const groups = every.filter((group) => group.options.length);

  const needle = query.trim().toLowerCase();
  const matching = (chosen: Record<string, string[]>) =>
    pulls
      .filter(
        (row) =>
          `${row.author.login} ${row.repository} ${row.number} ${row.title} ${row.reviewers.map((reviewer) => reviewer.login).join(" ")}`
            .toLowerCase()
            .includes(needle) &&
          every.every(
            (group) =>
              !chosen[group.field]?.length || group.of(row).some((value) => chosen[group.field].includes(value)),
          ),
      )
      .toSorted((a, b) => sorts[sort.key].compare(a, b) * (sort.reversed ? -1 : 1));
  return (
    <section
      id="pulls"
      aria-label="Pull requests"
      aria-busy={pending}
      className="group/pulls relative scroll-mt-8 overflow-hidden rounded-3xl border border-border bg-surface"
    >
      {pending && (
        <Progress aria-label="Loading pull requests" className="absolute inset-x-0 top-0">
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        </Progress>
      )}
      <Toolbar
        noun="pull requests"
        placeholder="Search or filter by author, reviewer, repository…"
        groups={groups}
        picked={picked}
        onPick={choose}
        query={query}
        onQuery={setQuery}
        sorts={Object.fromEntries(Object.entries(sorts).map(([value, option]) => [value, option.label]))}
        sort={sort.key}
        onSort={(key) => setSort({ key, reversed: false })}
        presets={presets.map((preset) => ({ ...preset, count: matching(preset.picked).length }))}
      />

      <div className="overflow-x-auto transition-opacity group-aria-busy/pulls:opacity-50">
        <ReviewRows rows={matching(picked)} me={me} sort={sort} onSort={onSort} picked={picked} onToggle={onToggle} />
        {day && day.total > day.rows.length && (
          <p className="border-t border-border px-8 py-4 text-sm text-subtle-foreground">
            {day.total.toLocaleString("en-US")} pull requests were opened that day. The first {day.rows.length} are
            loaded.
          </p>
        )}
        {recent && recent.total > pulls.length && (
          <p className="border-t border-border px-8 py-4 text-sm text-subtle-foreground">
            {pulls.length} pull requests loaded: every open one that is yours or awaits your review, and the{" "}
            {recent.rows.length} most recently updated of {recent.total.toLocaleString("en-US")}.
          </p>
        )}
      </div>
    </section>
  );
}

export { ReviewsTable };
