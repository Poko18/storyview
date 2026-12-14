"use client";

import { useCallback, useState } from "react";
import { happenings, MINUTE, type Compact, type Spot } from "@/lib/activity";
import { count } from "@/lib/format";
import type { Happening } from "@/lib/github";

// The kinds the charts tell apart, in the order squares stack and the legends list them.
const kinds = [
  { label: "Opened", swatch: "bg-foreground", fill: "fill-foreground" },
  { label: "Commits", swatch: "bg-ink-400", fill: "fill-ink-400" },
  { label: "Comments", swatch: "bg-lilac", fill: "fill-lilac" },
  { label: "Reviews", swatch: "bg-iris", fill: "fill-iris" },
  { label: "Review requests", swatch: "bg-sun", fill: "fill-sun" },
  { label: "Merged", swatch: "bg-mint", fill: "fill-mint" },
  { label: "Closed", swatch: "bg-coral", fill: "fill-coral" },
];
const COMMENT = 2;
const REVIEW = 3;
const MERGED = 5;
const CLOSED = 6;
const kindOf: Record<Happening["kind"], number> = {
  opened: 0,
  ready: 0,
  reopened: 0,
  commits: 1,
  pushed: 1,
  comment: COMMENT,
  review: REVIEW,
  requested: 4,
  merged: MERGED,
  closed: CLOSED,
};

// Newest first, as the ticks.
const decode = (data: Compact): Spot[] =>
  data.ticks.map(([minute, kind, pull, who]) => ({
    at: data.base + minute * MINUTE,
    kind: happenings[kind],
    k: kindOf[happenings[kind]],
    pull,
    who,
    bot: data.people[who].bot,
  }));

const tally = (events: Spot[]) => {
  const counts = kinds.map(() => 0);
  for (const event of events) counts[event.k]++;
  return counts;
};

const plural = (value: number, one: string, many = `${one}s`) => `${count(value)} ${value === 1 ? one : many}`;

// "<1 min", "47 min", "2.6 h", "7.9 d".
const span = (ms: number) => {
  const minutes = ms / MINUTE;
  if (minutes < 1) return "<1 min";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  if (minutes < 1440) return `${+(minutes / 60).toFixed(minutes < 600 ? 1 : 0)} h`;
  return `${+(minutes / 1440).toFixed(minutes < 14400 ? 1 : 0)} d`;
};

// The width of an element, kept up to date. Zero until it is measured in the browser, so a chart drawn from it
// is drawn there only, and the server and the browser render the same.
function useWidth() {
  const [width, setWidth] = useState(0);
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

// How wide a label is in the page's font at 12px, to keep labels from running into each other.
let context: CanvasRenderingContext2D | null = null;
function measure(text: string) {
  if (!context) {
    context = document.createElement("canvas").getContext("2d")!;
    context.font = `12px ${getComputedStyle(document.body).fontFamily}`;
  }
  return context.measureText(text).width;
}

export { CLOSED, COMMENT, decode, kinds, measure, MERGED, plural, REVIEW, span, tally, useWidth };
export type { Spot };
