"use client";

import { Button } from "@ui-sdk/react/button";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronsDownIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  ChevronsUpIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { tints } from "@/components/dashboard/diff";
import { span, type Line } from "@/lib/diff";
import type { Block } from "@/lib/review";
import { Lines } from "./notes";

const STEP = 10;

// A block of the story: the lines the agent quoted, with more of the file above and below on request, as on
// GitHub. `load` reads the file as it is at the head of the pull request; without it the block stays as quoted.
function StoryBlock({
  block,
  diff,
  load,
  place,
}: {
  block: Block;
  diff: Line[];
  load?: () => Promise<string[]>;
  place: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const [range, setRange] = useState<[number, number] | null>(null);
  const [file, setFile] = useState<string[]>();
  const [problem, setProblem] = useState("");
  const quoted = diff.filter((line) => {
    const at = block.side === "LEFT" ? line.before : line.at;
    return at !== undefined && at >= block.start && at <= block.end;
  });
  const ats = quoted.flatMap((line) => line.at ?? []);
  const [from, to] = range ?? [Math.min(...ats), Math.max(...ats)];
  const lines = range && file ? span(diff, file, ...range) : quoted;
  const above = Boolean(load) && ats.length > 0 && from > 1;
  const below = Boolean(load) && ats.length > 0 && (!file || to < file.length);

  const grow = (up: number, down: number) =>
    void load!().then(
      (text) => {
        setFile(text);
        setProblem("");
        setRange([Math.max(1, from - up), Math.min(text.length, to + down)]);
      },
      (error) => setProblem(error instanceof Error ? error.message : "Could not read the file."),
    );
  const row = (way: "up" | "down") => (
    <div className={`flex items-center gap-2 px-1 ${tints.hunk}`}>
      <Button
        data-variant="quiet"
        aria-label={way === "up" ? `Show ${STEP} lines above` : `Show ${STEP} lines below`}
        title={way === "up" ? `${STEP} lines above` : `${STEP} lines below`}
        onClick={() => (way === "up" ? grow(STEP, 0) : grow(0, STEP))}
      >
        {way === "up" ? (
          <ChevronsUpIcon aria-hidden="true" className="size-4" />
        ) : (
          <ChevronsDownIcon aria-hidden="true" className="size-4" />
        )}
      </Button>
      {way === "down" && problem && <span className="text-sm text-coral">{problem}</span>}
    </div>
  );

  return (
    <figure className="overflow-hidden rounded-2xl border border-border bg-background">
      <figcaption
        className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm ${open ? "border-b border-border" : ""}`}
      >
        <span className="min-w-0 flex-1 text-muted-foreground">{block.note}</span>
        <span className="ml-auto flex items-center gap-1">
          {place}
          {open && range && (
            <Button
              data-variant="quiet"
              aria-label="Show only the quoted lines"
              title="Show less"
              onClick={() => setRange(null)}
            >
              <ChevronsDownUpIcon aria-hidden="true" className="size-4" />
            </Button>
          )}
          {open && (above || below) && (
            <Button
              data-variant="quiet"
              aria-label="Show the whole file"
              title="Whole file"
              onClick={() => grow(Infinity, Infinity)}
            >
              <ChevronsUpDownIcon aria-hidden="true" className="size-4" />
            </Button>
          )}
          <Button
            data-variant="quiet"
            aria-expanded={open}
            aria-label={open ? "Fold the code" : "Unfold the code"}
            onClick={() => setOpen(!open)}
          >
            {open ? (
              <ChevronDownIcon aria-hidden="true" className="size-4" />
            ) : (
              <ChevronRightIcon aria-hidden="true" className="size-4" />
            )}
          </Button>
        </span>
      </figcaption>
      {open && (
        <>
          {above && row("up")}
          <Lines path={block.path} lines={lines} />
          {(below || problem) && row("down")}
        </>
      )}
    </figure>
  );
}

export { StoryBlock };
