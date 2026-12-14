"use client";

import { Button } from "@ui-sdk/react/button";
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import { useId, useMemo, useState } from "react";
import type { Compact, Unit, Zoom } from "@/lib/activity";
import { count, sum } from "@/lib/format";
import { Face } from "@/components/dashboard/face";
import { COMMENT, plural, REVIEW, useWidth, type Spot } from "./kinds";
import { STEPS, titleOf } from "./squares";

const HEIGHT = 720;
// The width of the column beside the ring, and the gap before it.
const SIDE = 416 + 32;
const PAD = 0.025;

// Who reviewed whose pull requests between two moments: a link from author to reviewer per pair, with the reviews
// and comments on each pull request between them. A comment or review on someone else's pull request counts as
// reviewing it. An author counts only if they did something themselves, so with bots hidden a bot's pull
// requests are nobody's.
function handoffs(data: Compact, events: Spot[], from: number, to: number) {
  const known = new Set(events.map((event) => event.who));
  const pairs = new Map<string, Map<number, number>>();
  for (const event of events) {
    if (event.at < from || event.at >= to) continue;
    const author = data.pulls[event.pull][2];
    if (!known.has(author) || author === event.who || (event.k !== COMMENT && event.k !== REVIEW)) continue;
    const key = `${author},${event.who}`;
    const pulls = pairs.get(key) ?? pairs.set(key, new Map()).get(key)!;
    pulls.set(event.pull, (pulls.get(event.pull) ?? 0) + 1);
  }
  return [...pairs].map(([key, pulls]) => {
    const [author, reviewer] = key.split(",").map(Number);
    return { author, reviewer, pulls, count: pulls.size };
  });
}
type Pair = ReturnType<typeof handoffs>[number];
const handed = (pairs: Pair[]) => sum(pairs.map((pair) => pair.count));

// The first `count` of a ranked list, with you in the last place when you would fall off it.
const topWith = (list: number[], count: number, me: number) => {
  const top = list.slice(0, count);
  const at = list.indexOf(me);
  if (at >= count) top[count - 1] = me;
  return top;
};

type Node = { who: number; others?: number; out: number; in: number; a0: number; am: number; a1: number; th: number };

// A ring of people, an arc each, split into the pull requests they wrote (pale) and reviewed (iris), with a
// ribbon from author to reviewer as thick as the pull requests between them. Beside it a day, week or month to
// pick, and the partners of whoever is picked on the ring.
function Handoffs({ data, events, units, zoom }: { data: Compact; events: Spot[]; units: Unit[]; zoom: Zoom }) {
  const id = useId();
  const [ref, width] = useWidth();
  const [picked, setPicked] = useState<number>();
  // The unit picked, and in which zoom; -1 is all of them.
  const [unit, setUnit] = useState<{ zoom: Zoom; index: number }>();
  const at = unit?.zoom === zoom ? unit.index : units.length - 1;
  const every = useMemo(() => units.map((one) => handoffs(data, events, one.start, one.end)), [data, events, units]);
  const whole = useMemo(
    () => handoffs(data, events, units[0].start, units.at(-1)!.end),
    [data, events, units],
  );
  const pairs = at < 0 ? whole : every[at];
  const wide = width >= 860;
  const total = new Map<number, number>();
  for (const pair of pairs) {
    total.set(pair.author, (total.get(pair.author) ?? 0) + pair.count);
    total.set(pair.reviewer, (total.get(pair.reviewer) ?? 0) + pair.count);
  }
  const ranked = [...total.keys()].toSorted((a, b) => total.get(b)! - total.get(a)! || a - b);
  // You, when you took part in the range: `data.me` is -1 otherwise, the same as the "others" node.
  const mine = (who: number) => data.me >= 0 && who === data.me;
  const kept = topWith(ranked, wide ? 16 : 10, data.me);
  const index = new Map(kept.map((who, at) => [who, at]));
  const nodes: Node[] = kept.map((who) => ({ who, out: 0, in: 0, a0: 0, am: 0, a1: 0, th: 0 }));
  if (ranked.length > kept.length)
    nodes.push({ who: -1, others: ranked.length - kept.length, out: 0, in: 0, a0: 0, am: 0, a1: 0, th: 0 });
  const merged = new Map<string, number>();
  for (const pair of pairs) {
    const source = index.get(pair.author) ?? kept.length;
    const target = index.get(pair.reviewer) ?? kept.length;
    if (source === target) continue;
    merged.set(`${source},${target}`, (merged.get(`${source},${target}`) ?? 0) + pair.count);
  }
  const links = [...merged].map(([key, count]) => {
    const [source, target] = key.split(",").map(Number);
    nodes[source].out += count;
    nodes[target].in += count;
    return { source, target, count, s0: 0, s1: 0, t0: 0, t1: 0 };
  });

  // On wide screens the ring takes the card's height and only the width its names need, and the panel beside it
  // takes the rest, so no gap opens between them.
  const ringHeight = wide ? Math.min(width - SIDE, HEIGHT) : Math.min(width + 10, 520);
  const ringWidth = wide ? Math.min(width - SIDE, ringHeight + 90) : width;
  const cx = ringWidth / 2;
  const cy = ringHeight / 2;
  const face = wide ? 14 : 11;
  const radius = Math.max(50, Math.min(ringWidth, ringHeight) / 2 - face - (wide ? 64 : 56));
  const faces = radius + 18 + face;
  const scale = (2 * Math.PI - PAD * nodes.length) / (sum(links.map((link) => link.count)) * 2);
  let angle = -Math.PI / 2;
  for (const node of nodes) {
    node.a0 = angle;
    node.am = angle + node.out * scale;
    node.a1 = node.am + node.in * scale;
    node.th = (node.a0 + node.a1) / 2;
    angle = node.a1 + PAD;
  }
  const outs = nodes.map((node) => node.a0);
  for (const link of links.toSorted((a, b) => a.target - b.target)) {
    link.s0 = outs[link.source];
    outs[link.source] += link.count * scale;
    link.s1 = outs[link.source];
  }
  const ins = nodes.map((node) => node.am);
  for (const link of links.toSorted((a, b) => a.source - b.source)) {
    link.t0 = ins[link.target];
    ins[link.target] += link.count * scale;
    link.t1 = ins[link.target];
  }
  // Faces start at their arc's middle and are pushed apart round the ring until their names no longer touch.
  const middles = nodes.map((node) => node.th);
  const apart = Math.min((wide ? 78 : 64) / faces, (2 * Math.PI) / nodes.length);
  for (let round = 0; round < 80; round++)
    for (let at = 0; at < nodes.length; at++) {
      const last = at === nodes.length - 1;
      const [one, next] = [nodes[at], nodes[last ? 0 : at + 1]];
      const gap = next.th + (last ? 2 * Math.PI : 0) - one.th;
      if (gap < apart) {
        one.th -= (apart - gap) / 2;
        next.th += (apart - gap) / 2;
      }
    }

  const first = picked ?? (data.me >= 0 && index.has(data.me) ? data.me : nodes[0]?.who);
  const chosen = Math.max(0, nodes.findIndex((node) => node.who === first));
  const selected: Node | undefined = nodes[chosen];
  const inner = radius - 2;
  // Each face sits out from the ring, further at the bottom and the sides, where names run wider.
  const spots = nodes.map((node) => {
    const r = faces + Math.max(0, -Math.sin(node.th)) * 14 + Math.abs(Math.cos(node.th)) * (wide ? 14 : 10);
    return { r, size: mine(node.who) ? face + 3 : face };
  });
  const point = (at: number, r = inner) => `${cx + r * Math.cos(at)} ${cy + r * Math.sin(at)}`;
  const arc = (r: number, a: number, b: number) =>
    `M ${point(a, r)} A ${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${point(b, r)}`;
  // A ribbon: along the ring under its author, through the middle to its reviewer, along the ring, and back.
  const ribbon = (link: (typeof links)[number]) =>
    `${arc(inner, link.s0, link.s1)} Q ${cx} ${cy} ${point(link.t0)} ` +
    `${arc(inner, link.t0, link.t1).replace(/^M [^A]+/, "")} Q ${cx} ${cy} ${point(link.s0)} Z`;
  const name = (node: Node) =>
    node.who < 0
      ? plural(node.others!, "other")
      : `${data.people[node.who].login}${data.people[node.who].bot ? " (bot)" : ""}`;
  const partners = new Map<number, { node: number; them: number; us: number }>();
  for (const link of links) {
    if (link.source !== chosen && link.target !== chosen) continue;
    const other = link.source === chosen ? link.target : link.source;
    const row = partners.get(other) ?? partners.set(other, { node: other, them: 0, us: 0 }).get(other)!;
    if (link.source === chosen) row.them += link.count;
    else row.us += link.count;
  }
  const rows = [...partners.values()].toSorted((a, b) => b.them + b.us - a.them - a.us).slice(0, 10);
  const most = Math.max(1, ...rows.map((row) => row.them + row.us));
  const you = selected !== undefined && mine(selected.who);
  const theirs = !selected || selected.who < 0 ? "their" : you ? "your" : `${data.people[selected.who].login}’s`;
  const counts = every.map(handed);
  // The axis runs to a round number with at most four steps, the way the square bars' axis does.
  const step = STEPS.find((value) => Math.max(1, ...counts) / value <= 4) ?? STEPS.at(-1)!;
  const highest = step * Math.ceil(Math.max(1, ...counts) / step);
  const ticks = Array.from({ length: highest / step + 1 }, (_, index) => index * step);
  const picker = (
    <div className={`flex flex-col gap-4 ${wide ? "min-h-36 flex-1" : ""}`}>
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className="font-medium">{at < 0 ? "All of it" : titleOf(units[at], zoom, data)}</span>
        <span className="text-muted-foreground">{plural(handed(pairs), "hand-off")}</span>
      </p>
      <ToggleGroup
        aria-label="Pick a stretch of time"
        data-variant="bare"
        value={[String(at)]}
        onValueChange={(next) => next[0] && setUnit({ zoom, index: Number(next[0]) })}
        deselectable={false}
        className={`flex items-stretch gap-1 ${wide ? "min-h-0 flex-1" : "h-36"}`}
      >
        <Toggle value="-1" data-variant="pick" className="rounded-lg px-3 text-sm">
          All
        </Toggle>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="relative flex min-h-0 min-w-0 flex-1 gap-0.5 pl-8">
            {ticks.map((tick) => (
              <span
                key={tick}
                aria-hidden="true"
                style={{ "--y": `${(tick / highest) * 100}%` } as React.CSSProperties}
                className="absolute right-0 bottom-(--y) left-0 flex translate-y-1/2 items-center gap-2 text-xs text-subtle-foreground tabular-nums"
              >
                <span className="w-6 text-right">{count(tick)}</span>
                <span className="h-px flex-1 bg-border" />
              </span>
            ))}
            {units.map((one, index) => (
              <Toggle
                key={one.key}
                value={String(index)}
                data-variant="pick"
                aria-label={`${titleOf(one, zoom, data)}, ${plural(counts[index], "hand-off")}`}
                title={`${titleOf(one, zoom, data)}: ${plural(counts[index], "hand-off")}`}
                className="flex min-w-0 flex-1 items-end rounded-md px-0.5"
              >
                <span
                  data-share
                  style={{ "--share": `${(counts[index] / highest) * 100}%` } as React.CSSProperties}
                  className="h-(--share) min-h-0.5 w-full rounded-xs bg-iris"
                />
              </Toggle>
            ))}
          </div>
          <p aria-hidden="true" className="flex justify-between pl-8 text-xs text-subtle-foreground">
            <span>{units[0].label}</span>
            <span>{units.at(-1)!.label}</span>
          </p>
        </div>
      </ToggleGroup>
    </div>
  );

  return (
    <div ref={ref} className={`flex gap-x-8 gap-y-6 ${wide ? "flex-row" : "flex-col"}`}>
      {!wide && picker}
      {width > 0 && nodes.length > 0 && (
        <div className="relative flex shrink-0 flex-col gap-2">
          <div
            className="relative h-(--h) w-(--w)"
            style={{ "--w": `${ringWidth}px`, "--h": `${ringHeight}px` } as React.CSSProperties}
          >
            <svg aria-hidden="true" width={ringWidth} height={ringHeight} className="block">
              <defs>
                {links.map((link, at) => (
                  <linearGradient
                    key={at}
                    id={`${id}-${at}`}
                    gradientUnits="userSpaceOnUse"
                    x1={cx + inner * Math.cos((link.s0 + link.s1) / 2)}
                    y1={cy + inner * Math.sin((link.s0 + link.s1) / 2)}
                    x2={cx + inner * Math.cos((link.t0 + link.t1) / 2)}
                    y2={cy + inner * Math.sin((link.t0 + link.t1) / 2)}
                  >
                    <stop offset={0} stopColor="currentColor" className="text-foreground" />
                    <stop offset={1} stopColor="currentColor" className="text-iris" />
                  </linearGradient>
                ))}
              </defs>
              {links
                .map((link, at) => ({ link, at, lit: link.source === chosen || link.target === chosen }))
                .toSorted((a, b) => Number(a.lit) - Number(b.lit))
                .map(({ link, at, lit }) => (
                  <path key={at} d={ribbon(link)} fill={`url(#${id}-${at})`} opacity={lit ? 0.7 : 0.07} />
                ))}
              {nodes.map((node, at) => (
                <g key={node.who} opacity={at === chosen ? 1 : 0.8} strokeWidth={9} fill="none">
                  {node.am - node.a0 > 2 / radius && (
                    <path d={arc(radius + 5, node.a0 + 1 / radius, node.am - 1 / radius)} className="stroke-foreground" />
                  )}
                  {node.a1 - node.am > 2 / radius && (
                    <path d={arc(radius + 5, node.am + 1 / radius, node.a1 - 1 / radius)} className="stroke-iris" />
                  )}
                </g>
              ))}
              {nodes.map((node, at) => (
                <line
                  key={node.who}
                  x1={cx + (radius + 10) * Math.cos(middles[at])}
                  y1={cy + (radius + 10) * Math.sin(middles[at])}
                  x2={cx + (spots[at].r - spots[at].size) * Math.cos(node.th)}
                  y2={cy + (spots[at].r - spots[at].size) * Math.sin(node.th)}
                  className="stroke-border"
                />
              ))}
            </svg>
            {nodes.map((node, at) => (
              <Toggle
                key={node.who}
                data-variant="bare"
                pressed={at === chosen}
                onPressedChange={() => setPicked(node.who)}
                style={
                  {
                    "--x": `${cx + spots[at].r * Math.cos(node.th)}px`,
                    "--y": `${cy + spots[at].r * Math.sin(node.th) - spots[at].size}px`,
                  } as React.CSSProperties
                }
                className="absolute top-(--y) left-(--x) flex -translate-x-1/2 flex-col items-center gap-1"
              >
                <Person data={data} node={node} big={wide} me={mine(node.who)} on={at === chosen} />
                <span
                  className={`max-w-22 truncate rounded-sm bg-surface px-1 text-xs ${at === chosen || mine(node.who) ? "font-medium text-foreground" : "text-muted-foreground"}`}
                >
                  {name(node)}
                </span>
              </Toggle>
            ))}
          </div>
          {/* Wide, in the corner the ring leaves free; narrow, under it, where the faces leave no corner. */}
          <p className={`flex gap-4 text-xs text-muted-foreground ${wide ? "absolute bottom-0 left-0" : ""}`}>
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-foreground" /> authored
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-iris" /> reviewed
            </span>
          </p>
        </div>
      )}
      <div
        style={wide ? ({ "--h": `${ringHeight}px` } as React.CSSProperties) : undefined}
        className={`flex min-w-0 flex-1 flex-col gap-6 ${wide ? "h-(--h)" : ""}`}
      >
        {wide && picker}
        {selected ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h3 className="font-medium">{name(selected)}</h3>
              <p className="text-sm text-muted-foreground">
                {plural(selected.out, "hand-off")} to reviewers, {plural(selected.in, "pull request")} as reviewer
              </p>
              <p className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-iris" /> reviewed {theirs} pull requests
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-foreground" /> {you ? "you" : "they"} reviewed theirs
                </span>
              </p>
            </div>
            {rows.length ? (
              <ol className="flex flex-col">
                {rows.map((row) => {
                  const node = nodes[row.node];
                  return (
                    <li key={node.who}>
                      <Button
                        data-variant="pick"
                        onClick={() => setPicked(node.who)}
                        className="flex h-8 w-full items-center justify-start gap-3 rounded-lg px-1 text-left text-sm"
                      >
                        <Person data={data} node={node} />
                        <span
                          className={`w-24 shrink-0 truncate sm:w-28 ${mine(node.who) ? "text-foreground" : "text-muted-foreground"}`}
                        >
                          {name(node)}
                        </span>
                        <span className="flex min-w-0 flex-1 items-center gap-0.5">
                          {row.them > 0 && (
                            <span
                              style={{ "--share": `${(row.them / most) * 100}%` } as React.CSSProperties}
                              className="h-2.5 w-(--share) min-w-0.5 rounded-xs bg-iris"
                            />
                          )}
                          {row.us > 0 && (
                            <span
                              style={{ "--share": `${(row.us / most) * 100}%` } as React.CSSProperties}
                              className="h-2.5 w-(--share) min-w-0.5 rounded-xs bg-foreground opacity-75"
                            />
                          )}
                          <span className="ml-2 text-xs text-subtle-foreground tabular-nums">{row.them + row.us}</span>
                        </span>
                      </Button>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="text-sm text-subtle-foreground">No hand-offs with anyone shown.</p>
            )}
          </div>
        ) : (
          <p className="text-muted-foreground">No hand-offs here.</p>
        )}
      </div>
    </div>
  );
}

function Person({ data, node, big, me, on }: { data: Compact; node: Node; big?: boolean; me?: boolean; on?: boolean }) {
  const size = big ? (me ? "size-8.5" : "size-7") : me ? "size-7" : "size-5.5";
  const ring = on
    ? "outline-2 outline-offset-2 outline-foreground"
    : me
      ? "outline-2 outline-offset-1 outline-lilac"
      : "";
  if (node.who < 0)
    return (
      <span
        className={`flex ${size} shrink-0 items-center justify-center rounded-full border border-border bg-raised text-xs text-muted-foreground ${ring}`}
      >
        +{node.others}
      </span>
    );
  return <Face person={data.people[node.who]} className={`${size} ${ring}`} />;
}

export { Handoffs };
