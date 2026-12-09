"use client";

import { Button } from "@ui-sdk/react/button";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { Textarea } from "@ui-sdk/react/textarea";
import {
  CircleCheckIcon,
  CircleDotIcon,
  CircleXIcon,
  LoaderCircleIcon,
  RadarIcon,
  ScanSearchIcon,
  WrenchIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { dropScan, endScan, placeFinding, scan } from "@/app/actions";
import { agents, efforts } from "@/lib/agents";
import type { Finding, Scan } from "@/lib/findings";
import { Board, BoardColumn } from "./board";
import { Choices } from "./choices";
import { Picker, type Option } from "./picker";
import { StatCards } from "./stat-cards";
import { Toolbar, type Picked } from "./toolbar";

const focuses: Option[] = [
  { value: "bug", label: "Bugs" },
  { value: "security", label: "Security" },
  { value: "performance", label: "Performance" },
  { value: "improvement", label: "Improvements" },
  { value: "tests", label: "Missing tests" },
];
const kindLabel = (kind: string) => focuses.find((focus) => focus.value === kind)?.label ?? kind;
const tones = { major: "text-coral", minor: "text-amber", nit: "text-muted-foreground" };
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

const order = { major: 0, minor: 1, nit: 2 };
const sorts = { severity: "Severity", newest: "Newest", file: "File" };
const lanes = [
  {
    status: "new",
    label: "To triage",
    note: "Reported by a scan. Decide: fix it or dismiss it.",
    empty: "Nothing to decide. Start a scan.",
    icon: <CircleDotIcon aria-hidden="true" className="size-4 text-lilac" />,
  },
  {
    status: "kept",
    label: "To fix",
    note: "You want these fixed. Copy one as a task for an agent.",
    empty: "Nothing waits for a fix.",
    icon: <WrenchIcon aria-hidden="true" className="size-4 text-amber" />,
  },
  {
    status: "fixed",
    label: "Fixed",
    note: "Done. A later scan will not report them again.",
    empty: "Nothing fixed yet.",
    icon: <CircleCheckIcon aria-hidden="true" className="size-4 text-mint" />,
  },
  {
    status: "dismissed",
    label: "Dismissed",
    note: "Not true, or not worth it. Also not reported again.",
    empty: "Nothing dismissed.",
    icon: <CircleXIcon aria-hidden="true" className="size-4 text-ink-400" />,
  },
] as const;
// What a card offers besides opening it, by where it is.
const steps: Record<Finding["status"], [label: string, to: Finding["status"]][]> = {
  new: [
    ["Keep to fix", "kept"],
    ["Dismiss", "dismissed"],
  ],
  kept: [["Fixed", "fixed"]],
  fixed: [["Reopen", "new"]],
  dismissed: [["Reopen", "new"]],
};
const task = (finding: Finding) =>
  `In ${finding.repository}, ${finding.file}:${finding.line}\n${finding.title}\n\n${finding.detail}\n\nSuggested: ${finding.suggestion}`;
const copy = (finding: Finding) => void navigator.clipboard?.writeText(task(finding)).catch(() => {});

// The bug finder: start a scan of a repository, follow it, and sort what it found.
function Findings({ scans, findings, repositories }: { scans: Scan[]; findings: Finding[]; repositories: Option[] }) {
  const router = useRouter();
  const [form, setForm] = useState<typeof blank | null>(null);
  const [problem, setProblem] = useState("");
  const [open, setOpen] = useState<Finding | null>(null);
  const [picked, setPicked] = useState<Picked>({});
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("severity");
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
  const fields = { repository: "Repository", kind: "Kind", severity: "Severity" } as const;
  const groups = Object.entries(fields).map(([field, label]) => ({
    field,
    label,
    options: [...new Set(findings.map((finding) => finding[field as keyof typeof fields]))]
      .toSorted()
      .map((value): [string, string] => [value, field === "kind" ? kindLabel(value) : value]),
  }));
  const shown = findings
    .filter(
      (finding) =>
        Object.entries(picked).every(
          ([field, values]) => !values.length || values.includes(finding[field as keyof typeof fields]),
        ) && `${finding.title} ${finding.file} ${finding.detail}`.toLowerCase().includes(query.toLowerCase()),
    )
    .toSorted(
      (a, b) =>
        a.repository.localeCompare(b.repository) ||
        (sort === "newest"
          ? b.id - a.id
          : sort === "file"
            ? a.file.localeCompare(b.file) || a.line - b.line
            : order[a.severity] - order[b.severity] || b.id - a.id),
    );
  const of = (status: Finding["status"]) => shown.filter((finding) => finding.status === status);
  const waiting = findings.filter((finding) => finding.status === "new" || finding.status === "kept");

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
            label: "To triage",
            value: String(findings.filter((finding) => finding.status === "new").length),
            note: `${findings.filter((finding) => finding.status === "new" && finding.severity === "major").length} major`,
          },
          {
            label: "To fix",
            value: String(findings.filter((finding) => finding.status === "kept").length),
            note: `in ${new Set(waiting.map((finding) => finding.repository)).size} repositories`,
          },
          {
            label: "Fixed",
            value: String(findings.filter((finding) => finding.status === "fixed").length),
            note: `${findings.filter((finding) => finding.status === "dismissed").length} dismissed`,
          },
          {
            label: "Scans",
            value: String(scans.length),
            note: busy ? `${scans.filter((item) => item.state === "running").length} running` : "none running",
          },
        ]}
      />

      {scans.length > 0 && (
        <section aria-label="Scans" className="shrink-0 overflow-hidden rounded-3xl border border-border bg-surface">
          <h2 className="flex items-center gap-2.5 px-6 py-4 font-medium">
            <RadarIcon aria-hidden="true" className="size-4 text-iris" />
            Scans
          </h2>
          <ul className="max-h-64 divide-y divide-border overflow-y-auto border-t border-border">
            {scans.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3">
                {item.state === "done" && <CircleCheckIcon aria-label="Done" className="size-4 shrink-0 text-mint" />}
                {item.state === "failed" && <CircleXIcon aria-label="Failed" className="size-4 shrink-0 text-coral" />}
                {item.state === "running" && (
                  <LoaderCircleIcon aria-label="Running" className="size-4 shrink-0 animate-spin text-lilac" />
                )}
                <span className="font-medium">
                  {item.repository}{" "}
                  <span className="font-normal text-subtle-foreground">{item.branch || "default branch"}</span>
                </span>
                <span className="text-sm text-muted-foreground">
                  {item.focus.split(", ").map(kindLabel).join(", ")}
                </span>
                {item.state === "running" ? (
                  <Progress
                    aria-label="Scan at work"
                    className="flex min-w-48 flex-1 flex-col gap-1.5 text-sm text-lilac"
                  >
                    <span className="truncate">
                      {item.tools ? `${item.tools} tool calls, last: ${item.note}` : item.note || "Starting"}
                    </span>
                    <ProgressTrack>
                      <ProgressIndicator />
                    </ProgressTrack>
                  </Progress>
                ) : (
                  <span
                    className={`min-w-0 flex-1 truncate text-sm ${item.state === "failed" ? "text-coral" : "text-muted-foreground"}`}
                  >
                    {item.note}
                  </span>
                )}
                <span className="text-sm text-subtle-foreground">{ago(item.at)}</span>
                <Button
                  data-variant="quiet"
                  title={item.state === "running" ? undefined : "Removes the scan and what it found"}
                  onClick={async () => {
                    await (item.state === "running" ? endScan(item.id) : dropScan(item.id)).catch(() => {});
                    router.refresh();
                  }}
                >
                  {item.state === "running" ? "Stop" : "Remove"}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Findings" className="flex shrink-0 flex-col rounded-3xl border border-border bg-background">
        <Toolbar
          noun="findings"
          placeholder="Search findings, or filter by repository, kind or severity…"
          groups={groups}
          picked={picked}
          onPick={setPicked}
          query={query}
          onQuery={setQuery}
          sorts={sorts}
          sort={sort}
          onSort={setSort}
          presets={[
            { id: "all", label: "All", picked: {}, count: findings.length },
            ...(Object.keys(order) as Finding["severity"][]).map((severity) => ({
              id: severity,
              label: severity[0].toUpperCase() + severity.slice(1),
              picked: { severity: [severity] },
              count: findings.filter((finding) => finding.severity === severity).length,
            })),
          ]}
        />
        <div className="px-4 pb-4">
          <Board label="Findings by status">
            {lanes.map((lane) => (
              <BoardColumn
                key={lane.status}
                icon={lane.icon}
                label={lane.label}
                count={of(lane.status).length}
                note={lane.note}
                empty={lane.empty}
              >
                {of(lane.status).map((finding, index, all) => (
                  <li key={finding.id} className="flex flex-col gap-2">
                    {/* Sorted by repository first, so each one starts with its name. */}
                    {finding.repository !== all[index - 1]?.repository && (
                      <h4 className="px-3 pt-2 text-sm text-muted-foreground">
                        {finding.repository}{" "}
                        <span className="text-subtle-foreground">
                          {all.filter((other) => other.repository === finding.repository).length}
                        </span>
                      </h4>
                    )}
                    <article className="flex flex-col gap-3 rounded-2xl border border-transparent bg-raised p-4 hover:border-border-strong">
                      <button type="button" onClick={() => setOpen(finding)} className="flex flex-col gap-3 text-left">
                        <span className="flex flex-wrap gap-1.5">
                          <Chip className={tones[finding.severity]}>{finding.severity}</Chip>
                          <Chip className="text-muted-foreground">{kindLabel(finding.kind)}</Chip>
                        </span>
                        <span className="line-clamp-3 font-medium">{finding.title}</span>
                        {finding.file && (
                          <span className="truncate font-mono text-sm text-subtle-foreground">
                            {finding.file}
                            {finding.line > 0 && `:${finding.line}`}
                          </span>
                        )}
                      </button>
                      <span className="flex flex-wrap gap-2">
                        {finding.status === "kept" && <Button onClick={() => copy(finding)}>Copy task</Button>}
                        {steps[finding.status].map(([label, to]) => (
                          <Button key={to} onClick={() => move(finding, to)}>
                            {label}
                          </Button>
                        ))}
                      </span>
                    </article>
                  </li>
                ))}
              </BoardColumn>
            ))}
          </Board>
        </div>
      </section>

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
                <Button onClick={() => copy(open)}>Copy task</Button>
                {steps[open.status].map(([label, to]) => (
                  <Button key={to} data-variant={to === "kept" ? "primary" : undefined} onClick={() => move(open, to)}>
                    {label}
                  </Button>
                ))}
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
