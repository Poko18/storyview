"use client";

import { Button } from "@ui-sdk/react/button";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { ArrowLeftIcon, HammerIcon, Maximize2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { findingFile, placeFinding } from "@/app/actions";
import { Lines } from "@/components/review/notes";
import type { Line } from "@/lib/diff";
import type { Finding, Repair } from "@/lib/findings";
import { Chip, copy, kindLabel, steps, tones } from "./finding-parts";
import { FindingStory, Source } from "./finding-story";
import { RepairDialog } from "./repair-dialog";
import { RunSession } from "./run-session";

const modes = ["Story", "Files", "Session"];

// One finding, read like a review: its story, the files it points at, and the session of the agent that found it.
// Opened from the board it is a modal over it, and "Full screen" loads its address as a page.
function FindingPage({
  finding,
  files,
  repair,
  modal = false,
}: {
  finding: Finding;
  files: { path: string; lines: Line[] }[];
  // The newest repair of it, if any.
  repair?: Repair;
  modal?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState("Story");
  const [repairing, setRepairing] = useState(false);
  const fixing = repair && (repair.state === "queued" || repair.state === "running");
  const move = async (status: Finding["status"]) => {
    await placeFinding(finding.id, status).catch(() => {});
    router.refresh();
  };

  const title = (
    <h1 className={modal ? "text-2xl font-medium" : "text-3xl font-medium tracking-tight"}>{finding.title}</h1>
  );
  const body = (
    <>
      <div className="flex flex-col gap-3">
        {modal ? (
          <div className="flex items-start gap-3">
            <DialogTitle render={title} className="min-w-0 flex-1" />
            {/* The address is already the finding's: loaded anew, it is its own page, not this modal. */}
            <Button
              data-variant="ghost"
              aria-label="Full screen"
              title="Full screen"
              onClick={() => window.location.reload()}
            >
              <Maximize2Icon aria-hidden="true" className="size-4" />
            </Button>
            <DialogClose render={<Button data-variant="ghost" aria-label="Close" />}>
              <XIcon aria-hidden="true" className="size-4" />
            </DialogClose>
          </div>
        ) : (
          <>
            <Link
              href="/findings"
              className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeftIcon aria-hidden="true" className="size-4" />
              All findings
            </Link>
            {title}
          </>
        )}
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
        <span className="ml-auto flex flex-wrap items-center gap-3">
          {repair && (
            <Link
              href={`/findings/repairs/${repair.id}`}
              className={`flex items-center gap-2 text-sm hover:text-foreground ${fixing ? "text-amber" : "text-muted-foreground"}`}
            >
              <HammerIcon aria-hidden="true" className="size-4" />
              {fixing ? repair.note : `storyview/repair-${repair.id}`}
            </Link>
          )}
          {!fixing && (finding.status === "new" || finding.status === "kept") && (
            <Button onClick={() => setRepairing(true)}>Repair</Button>
          )}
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
      {mode === "Session" && <RunSession kind="scan" id={finding.scan} />}
      <RepairDialog findings={repairing ? [finding] : []} onClose={() => setRepairing(false)} />
    </>
  );
  if (!modal) return body;
  return (
    <Dialog defaultOpen onOpenChange={(open) => !open && router.back()}>
      <DialogBackdrop />
      <DialogContent data-variant="finding" className="flex flex-col gap-6">
        {body}
      </DialogContent>
    </Dialog>
  );
}

export { FindingPage };
