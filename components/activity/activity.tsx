"use client";

import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { activityFeed } from "@/app/actions";
import { FEED, rangeOf, type Compact, type Event, type Zoom } from "@/lib/activity";
import { Feed } from "@/components/dashboard/feed";
import { Bone } from "@/components/dashboard/skeletons";
import { lost } from "@/components/review/start";
import { Handoffs } from "./handoffs";
import { decode, plural } from "./kinds";
import { Lifecycles } from "./lifecycles";
import { Squares, Tally, titleOf } from "./squares";

const SEEN = "storyview-activity-seen";
const tabs = [
  { value: "pulse", label: "Pulse" },
  { value: "lifecycles", label: "Lifecycles" },
  { value: "handoffs", label: "Hand-offs" },
];
// What the charts cover, and what the lifecycles cover.
const zooms: Record<Zoom, { label: string; range: string; now: string }> = {
  day: { label: "Day", range: "the last 14 days", now: "today" },
  week: { label: "Week", range: "the last 13 weeks", now: "this week so far" },
  month: { label: "Month", range: "the last 3 months", now: "this month so far" },
  sprint: { label: "Sprint", range: "", now: "" },
};
// The events of a stretch of time, with their words, or why they did not come. They come from the server as
// they are asked for, and again for each newer page: `now` is the page they were asked for.
type Feeding = { start: number; end: number; bots: boolean; now: number; events: Event[]; error?: string };

// Everything that happened on the pull requests of your organizations, three ways: how much of each kind per
// day, week or month, the pull requests as lifelines, and who hands off to whom for review.
function Activity({
  org,
  where,
  truncated,
  tab: first,
  data,
}: {
  org?: string;
  where: string;
  truncated: boolean;
  tab?: string | string[];
  data: Compact;
}) {
  const [tab, setTab] = useState(tabs.find((item) => item.value === first)?.value ?? "pulse");
  const [wanted, setZoom] = useState<Zoom>("day");
  // The sprint can go while its zoom is picked: then the days show.
  const zoom: Zoom = wanted === "sprint" && !data.units.sprint ? "day" : wanted;
  // People or people and bots, for each tab apart: bots crowd the hand-offs, so a choice made elsewhere stays there.
  const [botsIn, setBotsIn] = useState<Record<string, boolean>>({});
  const bots = botsIn[tab] ?? false;
  const setBots = (next: boolean) => setBotsIn({ ...botsIn, [tab]: next });
  // The column picked, and in which zoom: an index in one means nothing in another.
  const [picked, setPicked] = useState<{ zoom: Zoom; index: number }>();
  const [feed, setFeed] = useState<Feeding>();
  const [loading, start] = useTransition();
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
      localStorage.setItem(SEEN, new Date(data.now).toISOString());
    } catch {}
    queueMicrotask(() => setSeen(before));
  }, [data.now]);

  const decoded = useMemo(() => decode(data), [data]);
  const events = useMemo(() => (bots ? decoded : decoded.filter((event) => !event.bot)), [decoded, bots]);
  const units = data.units[zoom] ?? data.units.day;
  const [from, to] = rangeOf(units, zoom);
  const columns = units.map((unit) => ({
    unit,
    events: events.filter((event) => event.at >= unit.start && event.at < unit.end),
  }));
  const index = picked?.zoom === zoom ? picked.index : units.length - 1;
  const unit = units[index];
  const title = titleOf(unit, zoom, data);
  const chosen = columns[index].events;
  const fresh = seen ? chosen.filter((event) => event.at > Date.parse(seen)).length : 0;

  // The feed follows the pick, and only the one of the pick shows. The page leaves the words of the events out:
  // a feed of 200 events is some 400 kB of markup, and only the picked column's is ever shown.
  const key = `${unit.start}:${unit.end}:${bots}`;
  const shown = feed && `${feed.start}:${feed.end}:${feed.bots}` === key ? feed : undefined;
  // A refresh keeps the pick, so the feed of an older page stays in sight while the newer one's is asked for.
  const current = shown?.now === data.now;
  const ask = `${key}:${data.now}`;
  const asked = useRef("");
  useEffect(() => {
    asked.current = ask;
    if (current) return;
    start(async () => {
      const answer = await activityFeed(org, unit.start, unit.end, bots).catch(lost);
      if (asked.current !== ask) return;
      const what = "error" in answer ? { events: [], error: answer.error } : { events: answer };
      setFeed({ start: unit.start, end: unit.end, bots, now: data.now, ...what });
    });
  }, [ask, current, unit.start, unit.end, bots, org, data.now]);

  const pickTab = (next: string | null) => {
    if (!next) return;
    setTab(next);
    const query = new URLSearchParams(window.location.search);
    if (next === "pulse") query.delete("tab");
    else query.set("tab", next);
    window.history.replaceState(null, "", `?${query}`);
  };

  return (
    <Tabs value={tab} onValueChange={pickTab} className="flex flex-col gap-6">
      <TabsList aria-label="View" className="flex-wrap gap-x-5 gap-y-0 sm:gap-x-8">
        {tabs.map((item) => (
          <TabsTab key={item.value} value={item.value} className="whitespace-nowrap">
            {item.label}
          </TabsTab>
        ))}
      </TabsList>
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl aria-label="Zoom" value={zoom} onValueChange={(next) => next && setZoom(next as Zoom)}>
          <SegmentedControlIndicator />
          {Object.entries(zooms)
            .filter(([value]) => value !== "sprint" || data.units.sprint)
            .map(([value, item]) => (
              <SegmentedControlItem key={value} value={value}>
                {item.label}
              </SegmentedControlItem>
            ))}
        </SegmentedControl>
        <SegmentedControl
          aria-label="Whose activity"
          value={bots ? "all" : "people"}
          onValueChange={(next) => next && setBots(next === "all")}
        >
          <SegmentedControlIndicator />
          <SegmentedControlItem value="people">People</SegmentedControlItem>
          <SegmentedControlItem value="all">People and bots</SegmentedControlItem>
        </SegmentedControl>
        <p className="text-sm text-subtle-foreground">
          {bots ? "By people and bots" : "By people"} in {where},{" "}
          {zoom === "sprint" && data.sprint
            ? `${data.sprint.name} so far, which ends ${new Date(data.sprint.end).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
            : zooms[zoom][tab === "lifecycles" ? "now" : "range"]}
        </p>
        {truncated && (
          <p className="text-sm text-amber">
            Some pull requests are missing: more than 1,000 were updated within two days, and GitHub returns no more.
          </p>
        )}
      </div>

      <TabsPanel value="pulse" className="flex flex-col gap-6">
        <section aria-label="Events by kind" className="flex flex-col gap-4 rounded-3xl border border-border bg-surface p-5 sm:p-8">
          <Squares
            columns={columns}
            zoom={zoom}
            zone={data.zone}
            picked={index}
            onPick={(next) => setPicked({ zoom, index: next })}
          />
          <Tally title={title} events={chosen} />
        </section>
        <section
          aria-label="Feed"
          aria-busy={loading}
          className="flex flex-col gap-6 rounded-3xl border border-border bg-surface p-5 sm:p-8 transition-opacity aria-busy:opacity-50"
        >
          <h2 className="flex flex-wrap items-baseline gap-x-3 text-xl font-medium">
            {title}
            <span className="text-sm font-normal text-muted-foreground">
              {plural(chosen.length, "event")} on{" "}
              {plural(new Set(chosen.map((event) => event.pull)).size, "pull request")}
            </span>
            {fresh > 0 && <span className="text-sm font-normal text-lilac">{fresh} new since your last visit</span>}
          </h2>
          {chosen.length > FEED && <p className="text-sm text-subtle-foreground">The newest {FEED}.</p>}
          {chosen.length === 0 && <p className="text-muted-foreground">Nothing here.</p>}
          {shown?.error ? (
            <p role="alert" className="text-coral">
              {shown.error}
            </p>
          ) : shown ? (
            <Feed events={shown.events.map((event) => ({ ...event, fresh: Boolean(seen) && event.at > seen }))} />
          ) : (
            chosen.length > 0 && <Bone className="h-64 w-full" />
          )}
        </section>
      </TabsPanel>
      <TabsPanel value="lifecycles">
        <section aria-label="Lifecycles" className="rounded-3xl border border-border bg-surface p-5 sm:p-8">
          <Lifecycles data={data} events={decoded} bots={bots} from={from} to={to} />
        </section>
      </TabsPanel>
      <TabsPanel value="handoffs">
        <section aria-label="Hand-offs" className="rounded-3xl border border-border bg-surface p-5 sm:p-8">
          <Handoffs data={data} events={events} units={units} zoom={zoom} />
        </section>
      </TabsPanel>
    </Tabs>
  );
}

export { Activity };
