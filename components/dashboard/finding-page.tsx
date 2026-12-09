"use client";

import { Button } from "@ui-sdk/react/button";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { findingFile, placeFinding } from "@/app/actions";
import { Lines } from "@/components/review/notes";
import type { Line } from "@/lib/diff";
import type { Finding } from "@/lib/findings";
import { Chip, copy, kindLabel, steps, tones } from "./finding-parts";
import { FindingStory, Source } from "./finding-story";
import { ScanSession } from "./scan-session";

const modes = ["Story", "Files", "Session"];

// One finding, read like a review: its story, the files it points at, and the session of the agent that found it.
function FindingPage({ finding, files }: { finding: Finding; files: { path: string; lines: Line[] }[] }) {
  const router = useRouter();
  const [mode, setMode] = useState("Story");
  const move = async (status: Finding["status"]) => {
    await placeFinding(finding.id, status).catch(() => {});
    router.refresh();
  };

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href="/findings" className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon aria-hidden="true" className="size-4" />
          All findings
        </Link>
        <h1 className="text-3xl font-medium tracking-tight">{finding.title}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Chip className={tones[finding.severity]}>{finding.severity}</Chip>
          <Chip>{kindLabel(finding.kind)}</Chip>
          {finding.repository} at {finding.branch || "the default branch"}
          {finding.file && (
            <span className="font-mono break-all text-subtle-foreground">
              {finding.file}
              {finding.line > 0 && `:${finding.line}`}
            </span>
          )}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl aria-label="View" value={mode} onValueChange={(next) => setMode(next ?? mode)}>
          <SegmentedControlIndicator />
          {modes.map((item) => (
            <SegmentedControlItem key={item} value={item}>
              {item}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <span className="ml-auto flex flex-wrap gap-3">
          <Button onClick={() => copy(finding)}>Copy task</Button>
          {steps[finding.status].map(([label, to]) => (
            <Button key={to} data-variant={to === "kept" ? "primary" : undefined} onClick={() => move(to)}>
              {label}
            </Button>
          ))}
        </span>
      </div>

      {mode === "Story" && (
        <section aria-label="Story" className="rounded-3xl border border-border bg-surface p-8">
          <FindingStory finding={finding} />
        </section>
      )}
      {mode === "Files" &&
        (files.length ? (
          files.map((file) => (
            <Source key={file.path} label={file.path}>
              <Lines
                path={file.path}
                lines={file.lines}
                load={async () => {
                  const read = await findingFile(finding.id, file.path);
                  if ("error" in read) throw new Error(read.error);
                  return read.lines;
                }}
              />
            </Source>
          ))
        ) : (
          <p className="text-muted-foreground">
            The worktree of this scan is gone, so its files cannot be shown. The story has the lines the agent quoted.
          </p>
        ))}
      {mode === "Session" && <ScanSession id={finding.scan} />}
    </>
  );
}

export { FindingPage };
