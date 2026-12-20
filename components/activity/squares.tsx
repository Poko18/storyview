"use client";

import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import type { Compact, Unit, Zoom } from "@/lib/activity";
import { Swatch } from "@/components/dashboard/swatch";
import { count, sum } from "@/lib/format";
import { kinds, measure, plural, tally, useWidth, type Spot } from "./kinds";

const HEIGHT = 380;
const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10_000];
const short = new Intl.NumberFormat("en-US", { notation: "compact" }).format;
// A part of a unit's first day, named as the server's clock has it: the server cut the units.
const part = (unit: Unit, zone: string, options: Intl.DateTimeFormatOptions) =>
  new Date(unit.start).toLocaleDateString("en-US", { ...options, timeZone: zone });
// The first of a month, by the day's key.
const first = (unit: Unit) => unit.key.endsWith("-01");

type Column = { unit: Unit; events: Spot[] };

// The size of a square: the smallest round number of events per square whose tallest column still fits with
// squares at least `least` pixels wide, and how many squares a row of a column holds.
function fit(most: number, width: number, height: number, least: number) {
  let found = { each: 1, across: 1, size: 0 };
  for (const each of STEPS) {
    const squares = Math.ceil(most / each);
    let best = { across: 1, size: 0 };
    for (let across = 1; across <= 12; across++) {
      const size = Math.min(width / across, height / Math.ceil(squares / across));
      if (size > best.size) best = { across, size };
    }
    found = { each, across: best.across, size: Math.min(22, best.size) };
    // A column too narrow for the least square takes squares as wide as itself.
    if (best.size >= Math.min(least, width)) break;
  }
  return found;
}

// A column's kinds as squares of `each` events, by largest remainder, so the squares add up to its rounded total.
function squaresOf(counts: number[], each: number) {
  const total = sum(counts);
  const want = total ? Math.max(1, Math.round(total / each)) : 0;
  const exact = counts.map((count) => count / each);
  const whole = exact.map(Math.floor);
  exact
    .map((value, kind) => [value - whole[kind], kind])
    .toSorted((a, b) => b[0] - a[0])
    .slice(0, Math.max(0, want - sum(whole)))
    .forEach(([, kind]) => whole[kind]++);
  return whole.flatMap((count, kind) => Array<number>(count).fill(kind)).slice(0, want);
}

// What a column is called above the feed: "Mon, Dec 14", "This week so far", "Week of Dec 8", "November 2026".
function titleOf(unit: Unit, zoom: Zoom, { now, zone }: Pick<Compact, "now" | "zone">) {
  if (zoom === "day" || zoom === "sprint") return `${part(unit, zone, { weekday: "short" })}, ${unit.label}`;
  if (unit.end > now) return `This ${zoom} so far`;
  return zoom === "week" ? `Week of ${unit.label}` : `${unit.label} ${unit.key.slice(0, 4)}`;
}

// A column of countable squares per day, week or month, laid bottom up in kind order. Pressing a column picks it.
function Squares({
  columns,
  zoom,
  zone,
  picked,
  onPick,
}: {
  columns: Column[];
  zoom: Zoom;
  zone: string;
  picked: number;
  onPick: (index: number) => void;
}) {
  const [ref, width] = useWidth();
  const counts = columns.map((column) => tally(column.events));
  const totals = counts.map(sum);
  const day = zoom === "day" || zoom === "sprint";
  const left = width < 600 ? 34 : 44;
  const top = 32;
  const bottom = day ? 58 : 26;
  const plot = HEIGHT - top - bottom;
  const base = top + plot;
  const cell = (width - left) / columns.length;
  const { each, across, size } = fit(Math.max(1, ...totals), Math.min(cell * 0.8, 130), plot, width < 600 ? 9 : 12);
  const gap = size > 10 ? 2 : size > 5 ? 1.5 : 1;
  const squares = counts.map((column) => squaresOf(column, each));
  const rows = Math.max(1, ...squares.map((column) => Math.ceil(column.length / across)));
  const step = STEPS.find((value) => rows / value <= 4)!;
  const middle = (index: number) => left + (index + 0.5) * cell;
  const tops = squares.map((column) => base - Math.ceil(column.length / across) * size);
  const inside = (text: string, x: number) => {
    const half = measure(text) / 2;
    return Math.max(left + half, Math.min(width - half, x));
  };
  // Labels counted back from the latest, every `every`-th, plus the picked one and never a neighbour of it.
  // A day is named by its weekday over its date, a week by its Monday, a month by its name.
  const lines = (index: number) => {
    const { unit } = columns[index];
    return day ? [part(unit, zone, { weekday: "short" }), part(unit, zone, { day: "numeric" })] : [unit.label];
  };
  const label = (index: number) => lines(index)[0];
  const every = width ? Math.ceil((Math.max(...columns.map((_, index) => measure(label(index)))) + 10) / cell) : 1;
  const labelled = (index: number) =>
    index === picked || ((columns.length - 1 - index) % every === 0 && Math.abs(index - picked) >= every);
  const band = Math.min(cell - 2, across * size + 20);
  // A day's month sits under its first day and under the first column, unless a 1st follows too closely.
  let free = 0;
  const months = day
    ? columns.flatMap((column, index) => {
        const name = part(column.unit, zone, { month: "short" });
        if (!width || (!first(column.unit) && index > 0)) return [];
        const crowded = columns
          .slice(1)
          .some((other, after) => first(other.unit) && (after + 1) * cell < measure(name) + 10);
        if (index === 0 && crowded) return [];
        const x = Math.max(left + index * cell + (cell > 30 ? 4 : 0), free);
        free = x + measure(name) + 10;
        return [{ name, x, key: column.unit.key }];
      })
    : [];

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">One square is {plural(each, "event")}</p>
      <div ref={ref} className="relative h-(--h)" style={{ "--h": `${HEIGHT}px` } as React.CSSProperties}>
        {width > 0 && (
          <svg aria-hidden="true" width={width} height={HEIGHT} className="block text-xs">
            <rect x={middle(picked) - band / 2} y={2} width={band} height={HEIGHT - 4} rx={10} className="fill-raised" />
            {Array.from({ length: Math.floor(rows / step) + 1 }, (_, index) => {
              const y = Math.round(base - index * step * size);
              return (
                <g key={index}>
                  <rect x={left} y={y} width={width - left} height={1} className="fill-border" />
                  <text x={left - 8} y={y} textAnchor="end" dominantBaseline="middle" className="fill-subtle-foreground">
                    {short(index * step * across * each)}
                  </text>
                </g>
              );
            })}
            {squares.map((column, index) => (
              <g key={columns[index].unit.key}>
                {column.map((kind, at) => (
                  <rect
                    key={at}
                    x={middle(index) - (across * size) / 2 + (at % across) * size + gap / 2}
                    y={base - (Math.floor(at / across) + 1) * size + gap / 2}
                    width={size - gap}
                    height={size - gap}
                    rx={Math.min(2, size / 4)}
                    className={kinds[kind].fill}
                  />
                ))}
              </g>
            ))}
            {totals.map((total, index) => {
              const text = count(total);
              const wide = measure(text) > cell - 4;
              if (wide && index !== picked) return null;
              // A total wider than its column shows only when picked, lifted over its neighbours.
              const y = (wide ? Math.min(...tops.slice(Math.max(0, index - 1), index + 2)) : tops[index]) - 11;
              return (
                <text
                  key={columns[index].unit.key}
                  x={inside(text, middle(index))}
                  y={y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className={index === picked ? "fill-foreground" : "fill-muted-foreground"}
                >
                  {text}
                </text>
              );
            })}
            {columns.map((column, index) =>
              labelled(index) ? (
                <text
                  key={column.unit.key}
                  x={inside(label(index), middle(index))}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className={index === picked ? "fill-foreground" : "fill-subtle-foreground"}
                >
                  {lines(index).map((line, at) => (
                    <tspan key={at} x={inside(label(index), middle(index))} y={base + 13 + at * 15}>
                      {line}
                    </tspan>
                  ))}
                </text>
              ) : null,
            )}
            {months.map((month) => (
              <text key={month.key} x={month.x} y={base + 46} dominantBaseline="middle" className="fill-subtle-foreground">
                {month.name}
              </text>
            ))}
          </svg>
        )}
        <ToggleGroup
          aria-label="Pick a column"
          data-variant="bare"
          value={[String(picked)]}
          onValueChange={(next) => next[0] && onPick(Number(next[0]))}
          deselectable={false}
          style={{ "--left": `${left}px` } as React.CSSProperties}
          className="absolute inset-y-0 right-0 left-(--left) flex"
        >
          {columns.map((column, index) => (
            <Toggle
              key={column.unit.key}
              value={String(index)}
              data-variant="bare"
              aria-label={`${column.unit.label}, ${plural(totals[index], "event")}`}
              title={`${column.unit.label}: ${plural(totals[index], "event")}`}
              className="flex-1"
            />
          ))}
        </ToggleGroup>
      </div>
    </div>
  );
}

// The kinds of what was picked, with their counts: the legend of the chart and a readout in one.
function Tally({ title, events }: { title: string; events: Spot[] }) {
  const counts = tally(events);
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <span className="font-medium text-foreground">
        {title}: {plural(events.length, "event")}
      </span>
      {kinds.map((kind, index) => (
        <span key={kind.label} className={`flex items-center gap-1.5 whitespace-nowrap ${counts[index] ? "" : "opacity-50"}`}>
          <Swatch className={kind.swatch} />
          {count(counts[index])} {kind.label.toLowerCase()}
        </span>
      ))}
    </p>
  );
}

export { Squares, STEPS, Tally, titleOf };
