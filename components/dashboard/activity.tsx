"use client";

import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { CircleAlertIcon, CircleCheckIcon, CircleDashedIcon, CircleDotIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { PullRequest } from "@/lib/github";
import { Board, BoardColumn } from "./board";
import { DayBars } from "./day-bars";
import { Feed, type Event } from "./feed";
import { FindingsCard } from "./findings-card";
import { Picker } from "./picker";
import { PullCard } from "./pull-card";
import { StatCards } from "./stat-cards";

// Where a pull request stands on its way to a merge. A pull request is in the first column that fits.
const columns: {
  label: string;
  swatch: string;
  icon: React.ReactNode;
  empty: string;
  has: (row: PullRequest) => boolean;
}[] = [
  {
    label: "Draft",
    swatch: "bg-ink-400",
    icon: <CircleDashedIcon aria-hidden="true" className="size-4 text-ink-400" />,
    empty: "No drafts.",
    has: (row) => row.verdict === "draft",
  },
  {
    label: "Needs work",
    swatch: "bg-coral",
    icon: <CircleAlertIcon aria-hidden="true" className="size-4 text-coral" />,
    empty: "Nothing is blocked.",
    has: (row) => row.conflict || row.checks === "failing" || row.verdict === "changes" || row.unresolved > 0,
  },
  {
    label: "In review",
    swatch: "bg-lilac",
    icon: <CircleDotIcon aria-hidden="true" className="size-4 text-lilac" />,
    empty: "Nothing waits for a review.",
    has: (row) => row.verdict !== "approved",
  },
  {
    label: "Ready to merge",
    swatch: "bg-mint",
    icon: <CircleCheckIcon aria-hidden="true" className="size-4 text-mint" />,
    empty: "Nothing is approved yet.",
    has: () => true,
  },
];

const series = [
  { label: "Commits", swatch: "bg-ink-400", kinds: ["commits", "pushed"] },
  { label: "Comments", swatch: "bg-lilac", kinds: ["comment"] },
  { label: "Reviews", swatch: "bg-iris", kinds: ["review", "requested", "ready"] },
  { label: "Merged or closed", swatch: "bg-mint", kinds: ["merged", "closed", "reopened"] },
];

const scopes = { all: "Mine and to review", mine: "Opened by me", review: "Needs my review", everyone: "Everyone" };
type Scope = keyof typeof scopes;
const SEEN = "storyview-activity-seen";
const id = (pull: { repository: string; number: number }) => `${pull.repository}#${pull.number}`;

// Your pull requests as numbers, a board and a feed. One filter on top says whose they are.
function Activity({
  me,
  now,
  days,
  mine,
  review,
  recent,
  events,
}: {
  me: string;
  now: string;
  // The last two weeks, oldest first.
  days: { key: string; label: string }[];
  mine: PullRequest[];
  review: PullRequest[];
  recent: PullRequest[];
  events: (Event & { dayKey: string })[];
}) {
  const [scope, setScope] = useState<Scope>("all");
  const [authors, setAuthors] = useState<string[]>([]);
  const [who, setWho] = useState("people");
  // The time of the last visit, read after the first paint so the server and the browser draw the same.
  const [seen, setSeen] = useState("");
  // Once: in development React runs an effect twice, and the second run would read what the first wrote.
  const read = useRef(false);
  useEffect(() => {
    if (read.current) return;
    read.current = true;
    let before = "";
    try {
      before = localStorage.getItem(SEEN) ?? "";
      localStorage.setItem(SEEN, now);
    } catch {}
    queueMicrotask(() => setSeen(before));
  }, [now]);

  const asked = new Set(review.map(id));
  const by = (login: string) => !authors.length || authors.includes(login);
  const rows = {
    all: [...mine, ...review.filter((row) => row.author.login !== me)],
    mine,
    review,
    everyone: recent.filter((row) => row.verdict !== "merged" && row.verdict !== "closed" && by(row.author.login)),
  }[scope];
  const inScope = events.filter(
    (event) =>
      ({
        all: true,
        mine: event.pull.author === me,
        review: asked.has(id(event.pull)),
        everyone: by(event.pull.author) || by(event.actor.login),
      })[scope],
  );
  // Whose events the feed lists. The numbers and the chart count everyone's.
  const listed = inScope.filter(
    (event) => who === "all" || (event.actor.login !== me && (who === "bots" || !event.actor.bot)),
  );

  const placed = columns.map((column, index) => ({
    ...column,
    rows: rows.filter((row) => columns.findIndex((other) => other.has(row)) === index),
  }));
  const perDay = days.map((day) => ({
    label: day.label,
    counts: series.map(
      (item) => inScope.filter((event) => event.dayKey === day.key && item.kinds.includes(event.kind)).length,
    ),
  }));
  const total = (from: number, to: number, kinds?: string[]) =>
    days
      .slice(from, to)
      .map(
        (day) => inScope.filter((event) => event.dayKey === day.key && (!kinds || kinds.includes(event.kind))).length,
      );
  const sum = (counts: number[]) => counts.reduce((all, count) => all + count, 0);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          aria-label="Whose pull requests"
          value={scope}
          onValueChange={(next) => next && setScope(next as Scope)}
        >
          <SegmentedControlIndicator />
          {Object.entries(scopes).map(([value, label]) => (
            <SegmentedControlItem key={value} value={value}>
              {label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        {scope === "everyone" && (
          <div className="min-w-72 flex-1">
            <Picker
              label="Authors"
              placeholder="Anyone. Pick people to see only theirs."
              options={[...new Map(recent.map((row) => [row.author.login, row.author])).values()].map((person) => ({
                value: person.login,
                avatar: person.avatar,
              }))}
              value={authors}
              onChange={setAuthors}
            />
          </div>
        )}
      </div>

      <StatCards
        stats={[
          { label: "Needs your review", value: String(review.length), note: `${mine.length} of yours open` },
          {
            label: "Needs work",
            value: String(placed[1].rows.length),
            note: `${placed[1].rows.filter((row) => row.conflict).length} with conflicts, ${placed[1].rows.filter((row) => row.checks === "failing").length} failing checks`,
          },
          {
            label: "Merged",
            value: String(sum(total(0, 14, ["merged"]))),
            note: "pull requests, last 2 weeks",
            trend: total(0, 14, ["merged"]),
          },
          {
            label: "Activity",
            value: String(inScope.length),
            note: "events, last 2 weeks",
            trend: total(0, 14),
          },
        ]}
      />

      <FindingsCard
        title="Pull requests by status"
        note={
          <>
            Open pull requests: <span className="text-foreground">{scopes[scope].toLowerCase()}</span>
          </>
        }
        categories={placed.map((column) => ({ label: column.label, count: column.rows.length, swatch: column.swatch }))}
      >
        <DayBars title="Activity per day" series={series} days={perDay} />
      </FindingsCard>

      <Board label="Pull requests by status">
        {placed.map((column) => (
          <BoardColumn
            key={column.label}
            icon={column.icon}
            label={column.label}
            count={column.rows.length}
            empty={column.empty}
          >
            {column.rows.map((row) => (
              <PullCard key={row.id} row={row} />
            ))}
          </BoardColumn>
        ))}
      </Board>

      <section
        aria-label="Feed"
        className="flex shrink-0 flex-col gap-6 rounded-3xl border border-border bg-surface p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-baseline gap-3 text-xl font-medium">
            What happened
            {seen && listed.some((event) => event.at > seen) && (
              <span className="text-sm font-normal text-lilac">
                {listed.filter((event) => event.at > seen).length} new since your last visit
              </span>
            )}
          </h2>
          <SegmentedControl aria-label="Whose activity" value={who} onValueChange={(next) => setWho(next ?? who)}>
            <SegmentedControlIndicator />
            <SegmentedControlItem value="people">People</SegmentedControlItem>
            <SegmentedControlItem value="bots">People and bots</SegmentedControlItem>
            <SegmentedControlItem value="all">Everything</SegmentedControlItem>
          </SegmentedControl>
        </div>
        {scope === "everyone" && (
          <p className="text-sm text-subtle-foreground">
            The feed and the numbers above cover the pull requests you are part of, not everyone&apos;s.
          </p>
        )}
        {listed.length === 0 && <p className="text-muted-foreground">Nothing in the last two weeks.</p>}
        <Feed events={listed.map((event) => ({ ...event, fresh: Boolean(seen) && event.at > seen }))} />
      </section>
    </>
  );
}

export { Activity };
