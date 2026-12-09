"use client";

import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { createTooltipController, Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { useRouter, useSearchParams } from "next/navigation";
import { use, useOptimistic, useState } from "react";
import type { Day } from "@/lib/github";
import { outcomes } from "./data";
import { Listing } from "./use-param";

const STEP = 15;
const CELL = 13;
const LEFT = 0;
const TOP = 18;
const shades = ["", "opacity-30", "opacity-50", "opacity-75", "opacity-100"];
const weekdays = ["", "Mon", "", "Wed", "", "Fri", ""];
const ALL = { label: "All", swatch: "bg-lilac", fill: "fill-lilac" };
const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
  date.toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

// One square per day of the last year, like GitHub's contribution graph, for one outcome at a time.
// Brightness is how many pull requests were opened that day, in quarters of the days that had any.
function Heatmap({ days }: { days: Day[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const listing = use(Listing);
  // The clicked day is outlined at once, before its pull requests arrive.
  const [picked, setPicked] = useOptimistic(params.get("day"));
  // One tooltip serves every day.
  const [tooltip] = useState(() => createTooltipController<string>());
  const [shown, setShown] = useState(params.get("outcome") ?? ALL.label);
  const index = outcomes.findIndex((outcome) => outcome.label === shown);
  const outcome = outcomes[index] ?? ALL;
  const counts = days.map((day) =>
    index < 0 ? day.counts.reduce((total, count) => total + count, 0) : day.counts[index],
  );
  const busy = counts.filter(Boolean).toSorted((a, b) => a - b);
  const quarters = [0.25, 0.5, 0.75].map((share) => busy[Math.floor(busy.length * share)]);
  const offset = new Date(days[0].date).getUTCDay();
  const what = index < 0 ? "opened" : `opened, now ${shown.toLowerCase()}`;
  // A day links to the table below, filtered to the pull requests behind that square.
  // The picked day links back to the table without it.
  const link = (date: string | null) => {
    const query = new URLSearchParams(params);
    if (date) query.set("day", date);
    else query.delete("day");
    if (index < 0 || !date) query.delete("outcome");
    else query.set("outcome", shown);
    return `?${query}`;
  };

  return (
    <figure className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <figcaption className="text-muted-foreground">Opened per day</figcaption>

        <SegmentedControl
          aria-label="Outcome shown"
          value={shown}
          onValueChange={(next) => setShown(next ?? ALL.label)}
        >
          <SegmentedControlIndicator />
          {[ALL, ...outcomes].map((item) => (
            <SegmentedControlItem key={item.label} value={item.label}>
              {item.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </div>

      {/* Squares keep their size. A narrower card shows fewer months, the newest ones. */}
      <div className="flex gap-2">
        <div aria-hidden="true" className="mt-7.5 grid h-44 shrink-0 grid-rows-7 text-xs text-subtle-foreground">
          {weekdays.map((label, row) => (
            <span key={row} className="flex items-center">
              {label}
            </span>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 justify-end overflow-hidden mask-l-from-95%">
          <svg
            role="img"
            aria-label={`Pull requests ${what}, per day`}
            viewBox={`0 0 ${Math.ceil((days.length + offset) / 7) * STEP} ${TOP + 7 * STEP}`}
            className="h-52 shrink-0 fill-subtle-foreground"
          >
            {days.map((day, position) => {
              const count = counts[position];
              const level = count && 1 + quarters.filter((quarter) => count > quarter).length;
              const x = LEFT + Math.floor((position + offset) / 7) * STEP;
              const date = new Date(day.date);
              const label = `${format(date, { weekday: "short", month: "short", day: "numeric" })}: ${count} ${what}${count ? (picked === day.date ? ". Click to clear." : ". Click to list.") : ""}`;

              return (
                <g key={day.date}>
                  {date.getUTCDate() === 1 && (
                    <text x={x} y={10} fontSize={10}>
                      {format(date, { month: "short" })}
                    </text>
                  )}
                  <TooltipTrigger
                    controller={tooltip}
                    payload={label}
                    aria-label={label}
                    // ponytail: 361 tab stops would bury the page. Keyboard reach needs arrow-key grid focus.
                    tabIndex={-1}
                    render={<a href={count ? link(day.date) : undefined} />}
                    onClick={(event) => {
                      event.preventDefault();
                      if (!count) return;
                      const next = picked === day.date ? null : day.date;
                      listing.start(() => {
                        setPicked(next);
                        router.push(link(next), { scroll: false });
                      });
                    }}
                  >
                    <rect
                      x={x}
                      y={TOP + ((position + offset) % 7) * STEP}
                      width={CELL}
                      height={CELL}
                      rx={3}
                      className={`${count ? `${outcome.fill} ${shades[level]} cursor-pointer` : "fill-ink-800"} ${picked === day.date ? "stroke-foreground stroke-2" : ""}`}
                    />
                  </TooltipTrigger>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      <Tooltip controller={tooltip}>
        <TooltipContent<string>>{(state) => state.payload}</TooltipContent>
      </Tooltip>
      <p className="flex justify-end items-center gap-1.5 text-xs text-subtle-foreground">
        Fewer
        {shades.slice(1).map((shade) => (
          <span key={shade} aria-hidden="true" className={`size-3 rounded-xs ${outcome.swatch} ${shade}`} />
        ))}
        More
      </p>
    </figure>
  );
}

export { Heatmap };
