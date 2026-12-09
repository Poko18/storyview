"use client";

import { Button } from "@ui-sdk/react/button";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { Textarea } from "@ui-sdk/react/textarea";
import { CircleCheckIcon, CircleDotIcon, CircleXIcon, RadarIcon, ScanSearchIcon, WrenchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { dropScan, endScan, placeFinding, scan } from "@/app/actions";
import { agents, efforts } from "@/lib/agents";
import type { Finding, Scan } from "@/lib/findings";
import { Board, BoardColumn } from "./board";
import { Choices } from "./choices";
import { Picker, type Option } from "./picker";
import { StatCards } from "./stat-cards";

const focuses: Option[] = [
  { value: "bug", label: "Bugs" },
  { value: "security", label: "Security" },
  { value: "performance", label: "Performance" },
  { value: "improvement", label: "Improvements" },
  { value: "tests", label: "Missing tests" },
];
const kindLabel = (kind: string) => focuses.find((focus) => focus.value === kind)?.label ?? kind;
const tones = { major: "text-coral", minor: "text-amber", nit: "text-muted-foreground" };
const short = (repository: string) => repository.split("/")[1];
const ago = (at: string) =>
  new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const blank = {
  repositories: [] as string[],
  branch: "",
  focus: ["bug"],
  extra: "",
  model: "Sonnet 5.5",
  effort: "Medium",
};

function Chip({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <span className={`rounded-full bg-ink-700 px-2.5 py-0.5 text-sm ${className}`}>{children}</span>;
}

// The bug finder: start a scan of a repository, follow it, and sort what it found.
function Findings({ scans, findings, repositories }: { scans: Scan[]; findings: Finding[]; repositories: Option[] }) {
  const router = useRouter();
  const [form, setForm] = useState<typeof blank | null>(null);
  const [problem, setProblem] = useState("");
  const [open, setOpen] = useState<Finding | null>(null);
  const set = (change: Partial<typeof blank>) => setForm((now) => now && { ...now, ...change });
  const busy = scans.some((item) => item.state === "running");
  // A scan changes on the server only, so the page asks again while one runs.
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [busy, router]);

  const move = async (finding: Finding, status: Finding["status"]) => {
    await placeFinding(finding.id, status).catch(() => {});
    setOpen(null);
    router.refresh();
  };
  const of = (status: Finding["status"]) => findings.filter((finding) => finding.status === status);
  const lanes = [
    {
      status: "new",
      label: "New",
      empty: "Nothing new. Start a scan.",
      icon: <CircleDotIcon aria-hidden="true" className="size-4 text-lilac" />,
    },
    {
      status: "kept",
      label: "To fix",
      empty: "Keep a finding to collect it here.",
      icon: <WrenchIcon aria-hidden="true" className="size-4 text-amber" />,
    },
    {
      status: "dismissed",
      label: "Dismissed",
      empty: "Nothing dismissed.",
      icon: <CircleXIcon aria-hidden="true" className="size-4 text-ink-400" />,
    },
  ] as const;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground">
          An agent reads a branch of one of your local clones, with reading tools only, and reports what it found.
        </p>
        <Button
          data-variant="primary"
          onClick={() => {
            setProblem("");
            setForm(blank);
          }}
        >
          <ScanSearchIcon aria-hidden="true" className="size-4" />
          New scan
        </Button>
      </div>

      <StatCards
        stats={[
          {
            label: "New findings",
            value: String(of("new").length),
            note: `${of("new").filter((finding) => finding.severity === "major").length} major`,
          },
          { label: "To fix", value: String(of("kept").length), note: "kept by you" },
          { label: "Dismissed", value: String(of("dismissed").length), note: "not worth fixing" },
          {
            label: "Scans",
            value: String(scans.length),
            note: busy ? `${scans.filter((item) => item.state === "running").length} running` : "none running",
          },
        ]}
      />

      <Board label="Findings by status">
        <BoardColumn
          icon={<RadarIcon aria-hidden="true" className="size-4 text-iris" />}
          label="Scans"
          count={scans.length}
          empty="No scan yet."
        >
          {scans.map((item) => (
            <li key={item.id} className="flex flex-col gap-3 rounded-2xl bg-raised p-4">
              <span className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
                <span className="truncate">
                  {short(item.repository)}{" "}
                  <span className="text-subtle-foreground">{item.branch || "default branch"}</span>
                </span>
                {item.state === "done" && <CircleCheckIcon aria-label="Done" className="size-4 shrink-0 text-mint" />}
                {item.state === "failed" && <CircleXIcon aria-label="Failed" className="size-4 shrink-0 text-coral" />}
              </span>
              <span className="font-medium">
                Looking for {item.focus.split(", ").map(kindLabel).join(", ").toLowerCase()}
              </span>
              {item.state === "running" && (
                <Progress aria-label="Scan at work" className="flex flex-col gap-1.5 text-sm text-lilac">
                  <span className="truncate">
                    {item.tools ? `${item.tools} tool calls, last: ${item.note}` : item.note || "Starting"}
                  </span>
                  <ProgressTrack>
                    <ProgressIndicator />
                  </ProgressTrack>
                </Progress>
              )}
              {item.state !== "running" && (
                <span className={`text-sm ${item.state === "failed" ? "text-coral" : "text-muted-foreground"}`}>
                  {item.note}
                </span>
              )}
              <span className="flex items-center justify-between gap-3 text-sm text-subtle-foreground">
                {ago(item.at)}
                <Button
                  data-variant="quiet"
                  onClick={async () => {
                    await (item.state === "running" ? endScan(item.id) : dropScan(item.id)).catch(() => {});
                    router.refresh();
                  }}
                >
                  {item.state === "running" ? "Stop" : "Remove"}
                </Button>
              </span>
            </li>
          ))}
        </BoardColumn>
        {lanes.map((lane) => (
          <BoardColumn
            key={lane.status}
            icon={lane.icon}
            label={lane.label}
            count={of(lane.status).length}
            empty={lane.empty}
          >
            {of(lane.status).map((finding) => (
              <li key={finding.id}>
                <button
                  type="button"
                  onClick={() => setOpen(finding)}
                  className="flex w-full flex-col gap-3 rounded-2xl border border-transparent bg-raised p-4 text-left hover:border-border-strong"
                >
                  <span className="text-sm text-muted-foreground">
                    {short(finding.repository)}{" "}
                    <span className="text-subtle-foreground">{finding.branch || "default branch"}</span>
                  </span>
                  <span className="line-clamp-2 font-medium">{finding.title}</span>
                  <span className="flex flex-wrap gap-1.5">
                    <Chip className={tones[finding.severity]}>{finding.severity}</Chip>
                    <Chip className="text-muted-foreground">{kindLabel(finding.kind)}</Chip>
                  </span>
                  {finding.file && (
                    <span className="truncate font-mono text-sm text-subtle-foreground">
                      {finding.file}
                      {finding.line > 0 && `:${finding.line}`}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </BoardColumn>
        ))}
      </Board>

      <Dialog open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogBackdrop />
        <DialogContent data-variant="form">
          <DialogTitle>{open?.title}</DialogTitle>
          {open && (
            <div className="flex flex-col gap-4">
              <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <Chip className={tones[open.severity]}>{open.severity}</Chip>
                <Chip>{kindLabel(open.kind)}</Chip>
                {open.repository} at {open.branch || "the default branch"}
              </p>
              {open.file && (
                <p className="font-mono text-sm break-all text-subtle-foreground">
                  {open.file}
                  {open.line > 0 && `:${open.line}`}
                </p>
              )}
              <p className="whitespace-pre-wrap">{open.detail}</p>
              {open.suggestion && (
                <p className="rounded-2xl bg-ink-800 p-4 text-sm whitespace-pre-wrap text-muted-foreground">
                  {open.suggestion}
                </p>
              )}
              <p className="flex flex-wrap justify-end gap-3">
                <Button
                  onClick={() =>
                    void navigator.clipboard
                      ?.writeText(
                        `In ${open.repository}, ${open.file}:${open.line}\n${open.title}\n\n${open.detail}\n\nSuggested: ${open.suggestion}`,
                      )
                      .catch(() => {})
                  }
                >
                  Copy for an agent
                </Button>
                {open.status !== "dismissed" && <Button onClick={() => move(open, "dismissed")}>Dismiss</Button>}
                {open.status !== "new" && <Button onClick={() => move(open, "new")}>Back to new</Button>}
                {open.status !== "kept" && (
                  <Button data-variant="primary" onClick={() => move(open, "kept")}>
                    Keep to fix
                  </Button>
                )}
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={form !== null} onOpenChange={(next) => !next && setForm(null)}>
        <DialogBackdrop />
        <DialogContent data-variant="form">
          <DialogTitle>New scan</DialogTitle>
          {form && (
            <form
              className="flex flex-col gap-5"
              onSubmit={async (event) => {
                event.preventDefault();
                const failed = await scan(form).catch(() => ({ error: "The app did not answer." }));
                setProblem(failed?.error ?? "");
                if (failed?.error) return;
                setForm(null);
                router.refresh();
              }}
            >
              <Field>
                <FieldLabel>Repositories</FieldLabel>
                <Picker
                  label="Repositories"
                  placeholder="Pick one or more, up to five"
                  options={repositories}
                  value={form.repositories}
                  onChange={(next) => set({ repositories: next })}
                />
                <FieldDescription>Each needs a clone on this machine. One scan runs per repository.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel>Branch</FieldLabel>
                <Input
                  placeholder="The default branch"
                  value={form.branch}
                  onChange={(event) => set({ branch: event.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>Look for</FieldLabel>
                <Picker
                  label="Look for"
                  placeholder="Pick at least one"
                  options={focuses}
                  value={form.focus}
                  onChange={(next) => set({ focus: next })}
                />
              </Field>
              <Field>
                <FieldLabel>Extra instructions</FieldLabel>
                <Textarea
                  rows={3}
                  maxLength={4000}
                  placeholder="For example: only the code under src/payments."
                  value={form.extra}
                  onChange={(event) => set({ extra: event.target.value })}
                />
              </Field>
              <Choices
                rows={[
                  ["Model", Object.keys(agents["Claude Code"]), form.model, (model) => set({ model })],
                  ["Effort", efforts, form.effort, (effort) => set({ effort })],
                ]}
              />
              {problem && (
                <p role="alert" className="text-sm text-coral">
                  {problem}
                </p>
              )}
              <p className="flex justify-end gap-3">
                <Button type="button" onClick={() => setForm(null)}>
                  Cancel
                </Button>
                <Button type="submit" data-variant="primary">
                  Start scan
                </Button>
              </p>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export { Findings };
