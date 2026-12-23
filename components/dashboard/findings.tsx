"use client";

import { Button } from "@ui-sdk/react/button";
import { Checkbox, CheckboxGroup, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Textarea } from "@ui-sdk/react/textarea";
import {
  CircleCheckIcon,
  CircleDotIcon,
  CircleXIcon,
  ClockIcon,
  HammerIcon,
  LoaderCircleIcon,
  RadarIcon,
  ScanSearchIcon,
  WrenchIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { dropRepair, dropScan, endRepair, endScan, placeFinding, scan } from "@/app/actions";
import { defaultAgent } from "@/lib/agents";
import type { Finding, Repair, Scan } from "@/lib/findings";
import { Board, BoardColumn } from "./board";
import { Choices, agentRows, useAgents } from "./choices";
import { Chip, focuses, kindLabel, steps, tones } from "./finding-parts";
import { Picker, type Option } from "./picker";
import { RepairDialog } from "./repair-dialog";
import { Toolbar, type Picked } from "./toolbar";

const ago = (at: string) =>
  new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const blank = {
  repositories: [] as string[],
  branch: "",
  focus: ["bug"],
  extra: "",
  agent: defaultAgent,
  model: "Sonnet 5.5",
  effort: "Medium",
};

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
    note: "You want these fixed. Pick some and repair them, or copy one as a task.",
    empty: "Nothing waits for a fix.",
    icon: <WrenchIcon aria-hidden="true" className="size-4 text-amber" />,
  },
  {
    status: "repair",
    label: "In repair",
    note: "An agent fixes these on a branch of its own.",
    empty: "No repair at work.",
    icon: <HammerIcon aria-hidden="true" className="size-4 text-amber" />,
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

type Run = (Scan & { kind: "scan" }) | (Repair & { kind: "repair"; focus?: never });
const working = (run: Run) => run.state === "running" || run.state === "queued";

function State({ state }: { state: Run["state"] }) {
  if (state === "done") return <CircleCheckIcon aria-label="Done" className="size-4 shrink-0 text-mint" />;
  if (state === "failed") return <CircleXIcon aria-label="Failed" className="size-4 shrink-0 text-coral" />;
  if (state === "queued") return <ClockIcon aria-label="Waiting" className="size-4 shrink-0 text-subtle-foreground" />;
  return <LoaderCircleIcon aria-label="Running" className="size-4 shrink-0 animate-spin text-lilac" />;
}

const views = { board: "Board", sessions: "Sessions" };

// The bug finder: scans look for bugs, you sort what they found on the board, and repairs fix the ones you
// pick. The sessions view lists the scans and repairs themselves.
function Findings({
  scans: every,
  repairs: allRepairs,
  findings: all,
  repositories: known,
}: {
  scans: Scan[];
  repairs: Repair[];
  findings: Finding[];
  repositories: Option[];
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const view = params.get("view") === "sessions" ? "sessions" : "board";
  // The organization picked in the sidebar narrows the repositories, the scans and what they found.
  const org = params.get("org");
  const inOrg = (repository: string) => !org || repository.toLowerCase().startsWith(`${org.toLowerCase()}/`);
  const at = (path: string) => (org ? `${path}?org=${encodeURIComponent(org)}` : path);
  const [scans, repairs, findings, repositories] = [
    every.filter((item) => inOrg(item.repository)),
    allRepairs.filter((item) => inOrg(item.repository)),
    all.filter((item) => inOrg(item.repository)),
    known.filter((item) => inOrg(item.value)),
  ];
  const runs: Run[] = [
    ...scans.map((item) => ({ ...item, kind: "scan" as const })),
    ...repairs.map((item) => ({ ...item, kind: "repair" as const })),
  ].toSorted((a, b) => b.at.localeCompare(a.at));
  // The repair at work on a finding, and the one that fixed it.
  const fixing = new Map(
    repairs
      .filter((item) => working({ ...item, kind: "repair" }))
      .flatMap((item) => item.findings.map((id) => [id, item])),
  );
  const fixedBy = new Map(
    repairs.flatMap((item) => item.results.filter((result) => result.fixed).map((result) => [result.finding, item])),
  );
  const show = (next: string) => {
    const query = new URLSearchParams(params);
    if (next === "board") query.delete("view");
    else query.set("view", next);
    router.replace(query.size ? `${path}?${query}` : path, { scroll: false });
  };
  const [form, setForm] = useState<typeof blank | null>(null);
  const catalog = useAgents();
  const [problem, setProblem] = useState("");
  const [starting, setStarting] = useState(false);
  const [picked, setPicked] = useState<Picked>({});
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("severity");
  const [checked, setChecked] = useState<string[]>([]);
  const [repairing, setRepairing] = useState<Finding[]>([]);
  const set = (change: Partial<typeof blank>) => setForm((now) => now && { ...now, ...change });
  const busy = runs.some(working);
  // A scan or a repair changes on the server only, so the page asks again while one runs.
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [busy, router]);

  const move = async (list: Finding[], status: Finding["status"]) => {
    await Promise.all(list.map((finding) => placeFinding(finding.id, status).catch(() => {})));
    router.refresh();
  };
  // Only what nobody repairs yet and is not done with can be picked.
  const picks = (finding: Finding) =>
    !fixing.has(finding.id) && (finding.status === "new" || finding.status === "kept");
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
  const of = (lane: (typeof lanes)[number]["status"]) =>
    shown.filter((finding) =>
      lane === "repair" ? fixing.has(finding.id) : !fixing.has(finding.id) && finding.status === lane,
    );
  const chosen = shown.filter((finding) => checked.includes(String(finding.id)) && picks(finding));
  const moveAll = async (status: Finding["status"]) => {
    await move(chosen, status);
    setChecked([]);
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl aria-label="View" value={view} onValueChange={(next) => next && show(next)}>
          <SegmentedControlIndicator />
          {Object.entries(views).map(([id, label]) => (
            <SegmentedControlItem key={id} value={id}>
              {label}
              {id === "sessions" && runs.some(working) && (
                <span className="text-lilac tabular-nums">{runs.filter(working).length}</span>
              )}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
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

      {view === "sessions" ? (
        <section aria-label="Sessions" className="shrink-0 overflow-hidden rounded-3xl border border-border bg-surface">
          <h2 className="flex items-center gap-2.5 px-6 py-4 font-medium">
            <RadarIcon aria-hidden="true" className="size-4 text-iris" />
            Scans and repairs
            <span className="font-normal text-subtle-foreground tabular-nums">{runs.length}</span>
          </h2>
          {runs.length === 0 && (
            <p className="border-t border-border px-6 py-4 text-muted-foreground">
              No sessions yet. A scan looks for bugs, and a repair fixes the ones you pick on the board.
            </p>
          )}
          <ul className="divide-y divide-border border-t border-border">
            {runs.map((run) => (
              <li key={`${run.kind}-${run.id}`} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3">
                <State state={run.state} />
                <span className="flex items-center gap-2 font-medium">
                  {run.kind === "scan" ? (
                    <RadarIcon aria-label="Scan" className="size-4 shrink-0 text-iris" />
                  ) : (
                    <WrenchIcon aria-label="Repair" className="size-4 shrink-0 text-amber" />
                  )}
                  {run.repository}
                  <span className="font-normal text-subtle-foreground">
                    {run.kind === "scan"
                      ? run.branch || "default branch"
                      : `${run.findings.length} ${run.findings.length === 1 ? "finding" : "findings"}`}
                  </span>
                </span>
                {run.kind === "scan" && (
                  <span className="text-sm text-muted-foreground">
                    {run.focus.split(", ").map(kindLabel).join(", ")}
                  </span>
                )}
                {run.state === "running" ? (
                  <Progress
                    aria-label="Agent at work"
                    className="flex min-w-48 flex-1 flex-col gap-1.5 text-sm text-lilac"
                  >
                    <span className="truncate">
                      {run.tools ? `${run.tools} tool calls, last: ${run.note}` : run.note || "Starting"}
                    </span>
                    <ProgressTrack>
                      <ProgressIndicator />
                    </ProgressTrack>
                  </Progress>
                ) : (
                  <span
                    className={`min-w-0 flex-1 truncate text-sm ${run.state === "failed" ? "text-coral" : "text-muted-foreground"}`}
                  >
                    {run.note}
                  </span>
                )}
                <span className="text-sm text-subtle-foreground">{ago(run.at)}</span>
                <Button render={<Link href={at(`/findings/${run.kind}s/${run.id}`)} />}>Open</Button>
                <Button
                  data-variant="quiet"
                  title={
                    working(run)
                      ? undefined
                      : run.kind === "scan"
                        ? "Removes the scan, its session and worktree, and what it found"
                        : "Removes the repair, its session, its worktree and its branch with the commits on it"
                  }
                  onClick={async () => {
                    const action = working(run)
                      ? run.kind === "scan"
                        ? endScan
                        : endRepair
                      : run.kind === "scan"
                        ? dropScan
                        : dropRepair;
                    await action(run.id).catch(() => {});
                    router.refresh();
                  }}
                >
                  {working(run) ? "Stop" : "Remove"}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section
          aria-label="Findings"
          className="flex shrink-0 flex-col rounded-3xl border border-border bg-background"
        >
          {runs.some(working) && (
            <p className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border px-6 py-3 text-sm">
              {runs.filter(working).map((run) => (
                <Link
                  key={`${run.kind}-${run.id}`}
                  href={at(`/findings/${run.kind}s/${run.id}`)}
                  className="flex items-center gap-2 text-muted-foreground hover:text-foreground"
                >
                  <State state={run.state} />
                  {run.kind === "scan" ? "Scanning" : "Repairing"} {run.repository}
                  <span className="text-subtle-foreground">{run.note}</span>
                </Link>
              ))}
            </p>
          )}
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
          <CheckboxGroup
            aria-label="Selected findings"
            value={checked}
            onValueChange={(next) => setChecked(next as string[])}
          >
            {chosen.length > 0 && (
              <p className="flex flex-wrap items-center gap-3 border-y border-border px-6 py-3 text-muted-foreground">
                {chosen.length} selected
                <Button data-variant="primary" onClick={() => setRepairing(chosen)}>
                  <WrenchIcon aria-hidden="true" className="size-4" />
                  Repair {chosen.length}
                </Button>
                {chosen.some((finding) => finding.status === "new") && (
                  <Button onClick={() => moveAll("kept")}>Keep to fix</Button>
                )}
                <Button onClick={() => moveAll("dismissed")}>Dismiss</Button>
                <Button data-variant="quiet" onClick={() => setChecked([])}>
                  Clear
                </Button>
              </p>
            )}
            <div className="px-4 py-4">
              <Board label="Findings by status">
                {/* Five columns do not fit beside the sidebar: this one shows only while a repair is at work. */}
                {lanes
                  .filter((lane) => lane.status !== "repair" || fixing.size > 0)
                  .map((lane) => (
                    <BoardColumn
                      key={lane.status}
                      icon={lane.icon}
                      label={lane.label}
                      count={of(lane.status).length}
                      note={lane.note}
                      empty={lane.empty}
                    >
                      {of(lane.status).map((finding, index, all) => {
                        const doing = fixing.get(finding.id);
                        const done = fixedBy.get(finding.id);
                        return (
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
                              <span className="flex flex-wrap items-center gap-1.5">
                                {picks(finding) && (
                                  <Checkbox
                                    value={String(finding.id)}
                                    aria-label={`Select ${finding.title}`}
                                    className="mr-1"
                                  >
                                    <CheckboxIndicator />
                                  </Checkbox>
                                )}
                                <Chip className={tones[finding.severity]}>{finding.severity}</Chip>
                                <Chip className="text-muted-foreground">{kindLabel(finding.kind)}</Chip>
                              </span>
                              <Link href={at(`/findings/${finding.id}`)} className="flex flex-col gap-3 text-left">
                                <span className="line-clamp-3 font-medium">{finding.title}</span>
                                {finding.file && (
                                  <span className="truncate font-mono text-sm text-subtle-foreground">
                                    {finding.file}
                                    {finding.line > 0 && `:${finding.line}`}
                                  </span>
                                )}
                              </Link>
                              {doing ? (
                                <Link
                                  href={at(`/findings/repairs/${doing.id}`)}
                                  className="flex items-center gap-2 text-sm text-amber hover:text-foreground"
                                >
                                  <State state={doing.state} />
                                  <span className="truncate">{doing.note}</span>
                                </Link>
                              ) : (
                                <span className="flex flex-wrap items-center gap-2">
                                  {done && (
                                    <Link
                                      href={at(`/findings/repairs/${done.id}`)}
                                      className="font-mono text-sm text-mint hover:text-foreground"
                                    >
                                      storyview/repair-{done.id}
                                    </Link>
                                  )}
                                  {finding.status === "kept" && (
                                    <Button onClick={() => setRepairing([finding])}>Repair</Button>
                                  )}
                                  {steps[finding.status].map(([label, to]) => (
                                    <Button key={to} onClick={() => move([finding], to)}>
                                      {label}
                                    </Button>
                                  ))}
                                </span>
                              )}
                            </article>
                          </li>
                        );
                      })}
                    </BoardColumn>
                  ))}
              </Board>
            </div>
          </CheckboxGroup>
        </section>
      )}

      <RepairDialog
        findings={repairing}
        onClose={(started) => {
          setRepairing([]);
          if (started) setChecked([]);
        }}
      />

      <Dialog open={form !== null} onOpenChange={(next) => !next && setForm(null)}>
        <DialogBackdrop />
        <DialogContent data-variant="form">
          <DialogTitle>New scan</DialogTitle>
          {form && (
            <form
              className="flex flex-col gap-5"
              onSubmit={async (event) => {
                event.preventDefault();
                if (starting) return;
                setStarting(true);
                const failed = await scan(form).catch(() => ({ error: "The app did not answer." }));
                setStarting(false);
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
                <FieldDescription>
                  {org ? `Repositories of ${org}. ` : ""}Each needs a clone on this machine. One scan runs per
                  repository.
                </FieldDescription>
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
              <Choices rows={agentRows(catalog, form, set)} />
              {problem && (
                <p role="alert" className="text-sm text-coral">
                  {problem}
                </p>
              )}
              <p className="flex justify-end gap-3">
                <Button type="button" onClick={() => setForm(null)}>
                  Cancel
                </Button>
                <Button type="submit" data-variant="primary" disabled={starting}>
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
