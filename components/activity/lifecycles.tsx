"use client";

import { Button } from "@ui-sdk/react/button";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Toggle } from "@ui-sdk/react/toggle";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { lives, short, type Compact, type Life } from "@/lib/activity";
import { count } from "@/lib/format";
import { Face } from "@/components/dashboard/face";
import { Swatch } from "@/components/dashboard/swatch";
import { CLOSED, kinds, MERGED, plural, span, useWidth, type Spot } from "./kinds";
import { Tally } from "./squares";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ROW = 64;
const TRACK = 24;
const PAGE = 100;
// The hour, minute and second of a moment on the server's clock: the server cut the days, so the axis does too.
const clock = (at: number, zone: string) =>
  new Date(at).toLocaleTimeString("en-GB", { timeZone: zone, hourCycle: "h23" }).split(":").map(Number);
const midnight = (at: number, zone: string) => {
  const [hour, minute, second] = clock(at, zone);
  return at - (at % 1000) - ((hour * 60 + minute) * 60 + second) * 1000;
};
// Days are counted from noon, so one an hour longer or shorter for a clock change still lands on its own midnight.
const monday = (at: number, zone: string) => {
  const weekday = new Date(new Date(at).toLocaleDateString("en-CA", { timeZone: zone })).getUTCDay();
  return midnight(midnight(at, zone) - ((weekday + 6) % 7) * DAY + 12 * HOUR, zone);
};

const fate = (life: Life) =>
  life.fin
    ? `${life.fin.kind} after ${span(life.end - life.start)}`
    : `open for ${span(life.end - life.start)}`;
const ending = (fin: NonNullable<Life["fin"]>) => kinds[fin.kind === "merged" ? MERGED : CLOSED];
const newest = (list: Life[]) => list.toSorted((a, b) => b.start - a.start);
// Still open first, the oldest on top; then the most recently finished.
const openFirst = (list: Life[]) => [
  ...list.filter((life) => !life.fin).toSorted((a, b) => a.start - b.start),
  ...list.filter((life) => life.fin).toSorted((a, b) => b.end - a.end),
];
const sorts = { latest: newest, open: openFirst };
type Sort = keyof typeof sorts;

// Grid lines with date or hour labels for a stretch of time `width` pixels wide, at least 80 pixels apart.
function ticksOf(low: number, high: number, width: number, zone: string) {
  const length = high - low;
  const steps = [1, 2, 3, 6, 12, 24, 48, 96, 168, 336, 672];
  const hours = steps.find((step) => ((step * HOUR) / length) * width >= 80) ?? 672;
  const first = hours >= 168 ? monday(low, zone) : midnight(low, zone);
  const lines: { at: number; label: string }[] = [];
  for (let index = 0; index < 500; index++) {
    const at = hours < 24 ? first + index * hours * HOUR : midnight(first + index * hours * HOUR + 12 * HOUR, zone);
    if (at > high) break;
    if (at < low) continue;
    const [hour] = clock(at, zone);
    lines.push({ at, label: hours < 24 && hour ? `${String(hour).padStart(2, "0")}:00` : short(at, zone) });
  }
  return lines;
}

// The stretch of time a list of rows needs, with a little room at either end.
function windowOf(list: Life[], from: number) {
  const low = Math.max(from, Math.min(...list.map((life) => life.head)));
  const high = Math.max(...list.map((life) => life.tail));
  const pad = Math.max(high - low, 2 * HOUR) * 0.03;
  return [Math.max(from, low - pad), high + pad] as const;
}

type Scale = { low: number; high: number; width: number; now: number; ticks: ReturnType<typeof ticksOf> };
const xOf = (scale: Scale, at: number) => ((at - scale.low) / (scale.high - scale.low)) * scale.width;

// A pull request as a soft track from its first event to its end, its events as thin stripes in their kind's
// colour, a mint or coral cap where it was merged or closed, and a ring at now while it is open.
function Track({ life, scale }: { life: Life; scale: Scale }) {
  const middle = ROW / 2;
  const x0 = xOf(scale, Math.max(life.head, scale.low));
  const x1 = Math.max(xOf(scale, Math.min(life.tail, scale.high)), x0 + 2);
  const stripes = life.shown.filter((event) => event.k < MERGED).toSorted((a, b) => order[a.k] - order[b.k]);
  return (
    <svg aria-hidden="true" width={scale.width} height={ROW} className="block">
      {scale.ticks.map((line) => (
        <rect key={line.at} x={Math.round(xOf(scale, line.at))} width={1} height={ROW} className="fill-border" />
      ))}
      <rect x={Math.round(xOf(scale, scale.now))} width={1} height={ROW} className="fill-lilac" />
      <rect
        x={x0 - TRACK / 2}
        y={middle - TRACK / 2}
        width={x1 - x0 + TRACK}
        height={TRACK}
        rx={TRACK / 2}
        className="fill-ink-600"
      />
      {stripes.map((event, index) => (
        <rect
          key={index}
          x={Math.round(xOf(scale, event.at)) - 1.5}
          y={middle - (TRACK + 8) / 2}
          width={3}
          height={TRACK + 8}
          className={kinds[event.k].fill}
        />
      ))}
      {life.fin ? (
        <rect
          x={xOf(scale, life.end) - 2.5}
          y={middle - (TRACK + 14) / 2}
          width={5}
          height={TRACK + 14}
          rx={2.5}
          className={`${ending(life.fin).fill} stroke-surface`}
          strokeWidth={1.5}
        />
      ) : (
        <circle cx={x1} cy={middle} r={TRACK / 2 - 1} strokeWidth={2} className="fill-surface stroke-muted-foreground" />
      )}
    </svg>
  );
}
// Commits under comments, under requests, under reviews, under the opening.
const order = [4, 0, 2, 3, 1, 5, 6];

// Rows of pull requests on one time axis. Pressing a row picks it; its title goes to the pull request.
function Lifelines({
  list,
  data,
  from,
  picked,
  onPick,
  grouped,
}: {
  list: Life[];
  data: Compact;
  from: number;
  picked?: number;
  onPick: (pull: number) => void;
  // Still open ones under one heading and finished ones under another.
  grouped: boolean;
}) {
  const [ref, width] = useWidth();
  const [low, high] = windowOf(list, from);
  const scale: Scale = { low, high, width, now: data.now, ticks: ticksOf(low, high, width || 1, data.zone) };
  const both = list.some((life) => !life.fin) && list.some((life) => life.fin);
  const groups: [string | null, Life[]][] =
    grouped && both
      ? [
          ["Still open", list.filter((life) => !life.fin)],
          ["Finished", list.filter((life) => life.fin)],
        ]
      : [[null, list]];
  return (
    <div className="@container flex flex-col">
      <div className="flex px-2 @3xl:pl-102">
        <div ref={ref} className="relative h-6 min-w-0 flex-1 text-xs text-subtle-foreground">
          {width > 0 &&
            scale.ticks.map((line) => (
              <span
                key={line.at}
                style={{ "--x": `${Math.max(24, Math.min(width - 24, xOf(scale, line.at)))}px` } as React.CSSProperties}
                className="absolute left-(--x) -translate-x-1/2 whitespace-nowrap"
              >
                {line.label}
              </span>
            ))}
        </div>
      </div>
      {groups.map(([title, rows]) => (
        <section key={title ?? "all"} aria-label={title ?? undefined} className="flex flex-col">
          {title && (
            <h4 className="flex gap-2 py-1 text-sm font-medium">
              {title}
              <span className="font-normal text-subtle-foreground">{rows.length}</span>
            </h4>
          )}
          <ol className="flex flex-col">
            {rows.map((life) => {
              const [repo, number, , title] = data.pulls[life.pull];
              const repository = data.repos[repo];
              const author = data.people[life.author];
              return (
                <li
                  key={life.pull}
                  data-slot="lifeline"
                  className="relative flex flex-col gap-x-4 gap-y-1 px-2 @3xl:flex-row @3xl:items-center"
                >
                  <Toggle
                    data-variant="bare"
                    pressed={life.pull === picked}
                    onPressedChange={() => onPick(life.pull)}
                    aria-label={`Events of ${repository.split("/")[1]} #${number}`}
                    className="absolute inset-0"
                  />
                  <div className="pointer-events-none relative flex min-w-0 flex-col gap-0.5 @3xl:w-96 @3xl:shrink-0">
                    <Link
                      href={`/pulls/${repository}/${number}`}
                      className="pointer-events-auto truncate text-sm hover:underline"
                    >
                      <span className="text-muted-foreground">
                        {repository.split("/")[1]} #{number}
                      </span>{" "}
                      <span className="font-medium">{title}</span>
                    </Link>
                    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-subtle-foreground">
                      <Face person={author} className="size-4" />
                      <span className="truncate">{author.login}</span>
                      <Swatch className={life.fin ? ending(life.fin).swatch : "bg-ink-500"} />
                      <span className="whitespace-nowrap text-muted-foreground">{fate(life)}</span>
                      <span className="whitespace-nowrap">{plural(life.shown.length, "event")}</span>
                    </span>
                  </div>
                  <div className="pointer-events-none relative min-w-0 flex-1">
                    {width > 0 && <Track life={life} scale={scale} />}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}

// How many rows fit from the top of the list to the bottom of the window, below the axis and above the button
// under them, and at least five. Measured once the list shows: a hidden tab has no place on the page.
function useFit() {
  const [fit, setFit] = useState(10);
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const measure = () => {
      if (!node.offsetWidth) return;
      const top = node.getBoundingClientRect().top + window.scrollY;
      setFit(Math.max(5, Math.floor((window.innerHeight - top - 96) / ROW)));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return [ref, fit] as const;
}

const pools = [
  { value: "yours", label: "Yours" },
  { value: "reviewed", label: "You reviewed" },
  { value: "everyone", label: "Everyone" },
];

// The pull requests of the range as lifelines: the newest that fit the window, or what is still open first, and
// all of them on request.
function Lifecycles({
  data,
  events,
  bots,
  from,
  to,
}: {
  data: Compact;
  events: Spot[];
  bots: boolean;
  from: number;
  to: number;
}) {
  const [pool, setPool] = useState("yours");
  const [sort, setSort] = useState<Sort>("latest");
  const [picked, setPicked] = useState<number>();
  const [ref, fit] = useFit();
  const [all, setAll] = useState(false);
  // With all of them shown, rows a page at a time: every pull request of three months is some 40,000 elements.
  const [more, setMore] = useState(PAGE);
  const everything = useMemo(() => lives(data, events, bots, from, to), [data, events, bots, from, to]);
  const lists: Record<string, Life[]> = {
    yours: everything.filter((life) => life.author === data.me),
    reviewed: everything.filter((life) => life.author !== data.me && life.reviewed),
    everyone: everything,
  };
  const list = sorts[sort](lists[pool]);
  const rows = list.slice(0, all ? more : fit);
  const chosen = list.find((life) => life.pull === picked) ?? rows[0];
  const name = (life: Life) => {
    const [repo, number] = data.pulls[life.pull];
    const author = data.people[life.author].login;
    return `${data.repos[repo].split("/")[1]} #${number} by ${author}, opened ${short(life.start, data.zone)}, ${fate(life)}`;
  };
  const choose = (next: string | null) => {
    if (next) setPool(next);
    setPicked(undefined);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          aria-label="Whose pull requests"
          value={pool}
          onValueChange={choose}
          className="max-w-full overflow-x-auto"
        >
          <SegmentedControlIndicator />
          {pools.map((item) => (
            <SegmentedControlItem key={item.value} value={item.value} className="gap-2">
              {item.label}
              <span className="text-subtle-foreground tabular-nums">{lists[item.value].length}</span>
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <SegmentedControl aria-label="Order" value={sort} onValueChange={(next) => next && setSort(next as Sort)}>
          <SegmentedControlIndicator />
          <SegmentedControlItem value="latest">Latest</SegmentedControlItem>
          <SegmentedControlItem value="open">Open</SegmentedControlItem>
        </SegmentedControl>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {kinds.map((kind) => (
          <span key={kind.label} className="flex items-center gap-1.5">
            <Swatch className={kind.swatch} />
            {kind.label}
          </span>
        ))}
      </p>
      {rows.length ? (
        <>
          <div ref={ref}>
            <Lifelines
              list={rows}
              data={data}
              from={from}
              picked={chosen?.pull}
              onPick={setPicked}
              grouped={sort === "open"}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {list.length > fit && (
              <Button
                onClick={() => {
                  setAll(!all);
                  setMore(PAGE);
                }}
              >
                {all ? "Show fewer" : `Show all ${count(list.length)}`}
              </Button>
            )}
            {all && list.length > more && (
              <Button onClick={() => setMore(more + PAGE)}>Show {Math.min(PAGE, list.length - more)} more</Button>
            )}
            <p className="text-sm text-subtle-foreground">
              {sort === "latest"
                ? `The newest ${count(rows.length)} by opening, newest on top`
                : "Open ones first, oldest on top, then the most recently finished"}
            </p>
          </div>
          {chosen && <Tally title={name(chosen)} events={chosen.shown} />}
        </>
      ) : (
        <p className="text-muted-foreground">No pull requests here in this range.</p>
      )}
    </div>
  );
}

export { Lifecycles };
