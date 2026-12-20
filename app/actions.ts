"use server";

import { updateTag } from "next/cache";
import { expire, freshness } from "@/lib/kept";
import { lastSeen, ready, readyPull, type Mine } from "@/lib/mine";
import { outgoing } from "@/lib/review-check";
import { markSent, saveDraft, savedSent, type Draft } from "@/lib/review";
import { pullName, pullOf, type Target } from "@/lib/agents";
import {
  active,
  agentState,
  availableProviders,
  cleanup,
  freed,
  heads,
  onward,
  prune,
  queued,
  ranIn,
  reserve,
  resize,
  resume,
  running,
  start,
  startTogether,
  status,
  stop,
  type,
  unqueue,
  wait,
  waitMany,
} from "@/lib/agent";
import { agentLimit, groupPattern, reviewed, setAgentLimit, setGroupPattern, setStaleDays, staleDays } from "@/lib/db";
import { cleanGroupPattern } from "@/lib/groups";
import { hide, stillHidden, unhide } from "@/lib/hidden";
import { marking, markers, removeMarker, saveMarker, type Marker } from "@/lib/markers";
import { connected } from "@/lib/jira";
import { cleanTracker, removeTracker, saveTracker, trackers, type Tracker } from "@/lib/trackers";
import { cleanPin, pinnedSha, removePin, savePin, type Pin } from "@/lib/pins";
import { githubReads } from "@/lib/shipping-reads";
import { limits } from "@/lib/usage";
import { dismiss, requested, waiting } from "@/lib/requests";
import { findings, moveFinding } from "@/lib/findings";
import { notifying, removeRule, saveRule, type Rule } from "@/lib/rules";
import { dropNotice, notices } from "@/lib/notify";
import {
  checkAgyLimits,
  checkCodexLimits,
  checkLimits,
  continueScan,
  endScanSession,
  fixedFile,
  forgetScan,
  listScans,
  scanSession,
  startScan,
  stopScan,
} from "@/lib/scan";
import {
  continueRepair,
  endRepairSession,
  forgetRepair,
  listRepairs,
  repairSession,
  startRepairs,
  stopRepair,
} from "@/lib/repair";
import { feedOf } from "@/lib/activity";
import {
  TAG,
  amend,
  explain,
  fileLines,
  freshPull,
  orgActivity,
  people,
  pull,
  pullTag,
  merge,
  setState,
  since,
  submit,
  token,
  viewer,
} from "@/lib/github";

// You dismissed a request: it leaves the bell, and its automatic review leaves the queue. One you started stays.
const dismissed = (target: Target) => {
  dismiss(pullName(target));
  prune((pull) => pullName(pull).toLowerCase() !== pullName(target).toLowerCase());
};

// You dealt with the pull request itself: no review of it waits any more, whoever queued it.
const dealt = (target: Target) => {
  dismiss(pullName(target));
  unqueue(target);
};

// Actions can be called with any arguments, so the pull request is checked again here.
function named({ owner, repository, number }: Target) {
  // A name made of dots only is a folder, not a repository, and these values also name the worktree.
  const name = /^(?!\.+$)[\w.-]+$/;
  if (!name.test(owner) || !name.test(repository) || !Number.isInteger(number) || number < 1) {
    throw new Error("Not a pull request.");
  }
  return { owner, repository, number };
}

function checked(pr: Target) {
  const target = named(pr);
  const personal = token();
  if (!personal) throw new Error("Run `gh auth login`, or set GITHUB_TOKEN.");
  return { personal, target };
}

const failed = async (error: unknown) => ({ error: (await explain(error)).message });

// Whether what the pages show is being fetched again, and how many seconds old the oldest of it is.
async function fresh() {
  return freshness();
}

async function refresh() {
  updateTag(TAG);
  expire();
}

async function startReview(
  pr: Target,
  choice: { agent: string; model: string; effort: string; extra?: string; auto?: boolean; fix?: boolean },
) {
  let release: (() => void) | undefined;
  try {
    const { personal, target } = checked(pr);
    // A second press while the agent works takes no place: `start` changes nothing then.
    release = running(target) ? () => {} : reserve(agentLimit());
    // Read fresh, not from the cache: the agent must review the commit GitHub has now.
    updateTag(pullTag(target.owner, target.repository, target.number));
    const data = await pull(personal, target.owner, target.repository, target.number);
    if (!data) throw new Error("Pull request not found.");
    const full = {
      ...choice,
      extra: String(choice.extra ?? "").slice(0, 4000),
      auto: choice.auto === true,
      fix: choice.fix === true,
      mine: await viewer(personal).then(
        (self) => self.login === data.author.login,
        () => false,
      ),
    };
    // With every place taken it waits in the queue, which starts it once an agent is free.
    if (!release) {
      await wait(target, full);
      return { queued: true };
    }
    await start({ ...target, ...data }, full);
  } catch (error) {
    return failed(error);
  } finally {
    release?.();
  }
}

async function startReviewTogether(
  prs: Target[],
  choice: { agent: string; model: string; effort: string; extra?: string; auto?: boolean },
) {
  let release: (() => void) | undefined;
  try {
    const personal = token();
    if (!personal) throw new Error("Run `gh auth login`, or set GITHUB_TOKEN.");
    const list = (Array.isArray(prs) ? prs : []).map(named);
    const targets = [...new Map(list.map((target) => [pullName(target).toLowerCase(), target])).values()];
    if (!targets.length) throw new Error("Pick at least one pull request.");
    if (targets.length > 10) throw new Error("Review at most 10 pull requests in one session.");
    if (targets.length === 1) return startReview(targets[0], choice);
    const full = {
      ...choice,
      extra: String(choice.extra ?? "").slice(0, 4000),
      auto: choice.auto === true,
      fix: false,
    };
    release = reserve(agentLimit());
    if (!release) {
      await waitMany(targets, full);
      return { queued: true };
    }
    const self = await viewer(personal).then(
      (who) => who.login,
      () => "",
    );
    const loaded = await Promise.all(
      targets.map(async (target) => {
        updateTag(pullTag(target.owner, target.repository, target.number));
        const data = await pull(personal, target.owner, target.repository, target.number);
        if (!data) throw new Error(`Pull request ${target.repository} #${target.number} not found.`);
        return { ...target, ...data };
      }),
    );
    const mine = loaded.filter((item) => self && item.author.login === self);
    await startTogether(loaded, full, mine);
  } catch (error) {
    return failed(error);
  } finally {
    release?.();
  }
}

async function cancelQueued(pr: Target) {
  unqueue(named(pr));
}

// Both touch only this machine, so they work without a GitHub token, also one lost during a run.
async function reviewStatus(pr: Target) {
  return status(named(pr));
}

async function stopReview(pr: Target) {
  stop(named(pr));
}

async function changePull(pr: Target, kind: "reviewer" | "label" | "assignee", value: string, on: boolean) {
  try {
    const { personal, target } = checked(pr);
    if (!["reviewer", "label", "assignee"].includes(kind) || !value || value.length > 100)
      throw new Error("Bad value.");
    if (kind !== "label" && !/^[\w-]+$/.test(value)) throw new Error("Not a GitHub login.");
    await amend(personal, target, kind, value, on);
    updateTag(pullTag(target.owner, target.repository, target.number));
  } catch (error) {
    return failed(error);
  }
}

// Changes one of your own pull requests on GitHub, and only when you press its button.
async function setPullState(pr: Target, to: "draft" | "ready" | "closed") {
  try {
    const { personal, target } = checked(pr);
    if (!["draft", "ready", "closed"].includes(to)) throw new Error("Bad value.");
    await setState(personal, target, to);
    if (to === "closed") unqueue(target);
    updateTag(TAG);
    expire();
    updateTag(pullTag(target.owner, target.repository, target.number));
  } catch (error) {
    return failed(error);
  }
}

// Merges one of your own pull requests on GitHub, at the commit its page showed, only when you press Merge.
async function mergePull(pr: Target, sha: string) {
  try {
    const { personal, target } = checked(pr);
    if (!/^[0-9a-f]{40}$/.test(String(sha))) throw new Error("Not a commit.");
    // The page may be older than a new review or a red check.
    const now = await freshPull(personal, target.owner, target.repository, target.number);
    if (!now || now.sha !== sha || !readyPull(now))
      throw new Error("It is no longer ready to merge. Reload to see why.");
    await merge(personal, target, sha);
    unqueue(target);
    updateTag(TAG);
    expire();
    updateTag(pullTag(target.owner, target.repository, target.number));
  } catch (error) {
    return failed(error);
  }
}

// Sends your review to GitHub: the verdict, the summary and the comments you kept. This is the only
// place the app writes a review, and it runs only when you press Submit.
async function submitReview(
  pr: Target,
  review: { commit: string; verdict: string; body: string; comments: unknown[]; sent: string | null },
) {
  try {
    const { personal, target } = checked(pr);
    // The commit the page showed: the line numbers of the comments are those of its diff.
    if (!/^[0-9a-f]{40}$/.test(String(review.commit))) throw new Error("Not a commit.");
    // A page that missed a send still shows what went out as waiting, and would post it again.
    if ((savedSent(target)?.at ?? null) !== (review.sent ?? null))
      throw new Error("A review was sent since this page loaded. Reload the page before you send another.");
    const out = outgoing(review);
    const url = await submit(personal, target, { commit: review.commit, ...out });
    // GitHub has the review by now. A local record that fails must not make it look unsent.
    let at = new Date().toISOString();
    let unrecorded = false;
    try {
      at = markSent(target, url, out).at;
    } catch {
      unrecorded = true;
    }
    // You are off the pull request's requested reviewers now, so the lists and the bell change too.
    try {
      dealt(target);
      expire();
    } catch {}
    updateTag(TAG);
    updateTag(pullTag(target.owner, target.repository, target.number));
    return { url, at, unrecorded };
  } catch (error) {
    return failed(error);
  }
}

async function keepDraft(
  pr: Target,
  of: string | null,
  draft: Draft,
  typed: { body: boolean; verdict: boolean },
  sent: string | null,
) {
  // A draft stays on this machine, so it needs no GitHub token.
  const target = named(pr);
  if (JSON.stringify(draft).length > 500_000) throw new Error("Too large.");
  return saveDraft(
    target,
    of,
    {
      verdict: String(draft.verdict),
      body: String(draft.body),
      notes: draft.notes.map((note) => ({
        id: String(note.id),
        path: String(note.path),
        line: Number(note.line),
        side: note.side === "LEFT" ? "LEFT" : "RIGHT",
        body: String(note.body),
        severity: note.severity,
        by: note.by === "you" ? "you" : "agent",
        kept: Boolean(note.kept),
        head: note.head ? String(note.head).slice(0, 40) : undefined,
      })),
    },
    { body: Boolean(typed?.body), verdict: Boolean(typed?.verdict) },
    sent === null ? null : String(sent),
  );
}

type LoadedPull = Target & NonNullable<Awaited<ReturnType<typeof pull>>>;

async function withCompanions(personal: string, main: LoadedPull): Promise<LoadedPull[]> {
  const { run } = await ranIn(main);
  if (!run?.with || run.with.length <= 1) return [main];
  const self = pullName(main).toLowerCase();
  const others = (
    await Promise.all(
      run.with
        .map(pullOf)
        .filter((item): item is Target => item !== undefined && pullName(item).toLowerCase() !== self)
        .map(async (item): Promise<LoadedPull | null> => {
          const loaded = await pull(personal, item.owner, item.repository, item.number).catch(() => null);
          return loaded ? { ...item, ...loaded } : null;
        }),
    )
  ).filter((item): item is LoadedPull => item !== null);
  return [main, ...others];
}

// Opens the last session of a pull request again, in a new terminal.
async function resumeSession(pr: Target) {
  try {
    const { personal, target } = checked(pr);
    const data = await pull(personal, target.owner, target.repository, target.number);
    if (!data) throw new Error("Pull request not found.");
    const group = await withCompanions(personal, { ...target, ...data });
    await resume(group.length > 1 ? group : group[0]);
  } catch (error) {
    return failed(error);
  }
}

// Takes the new commits of a pull request into the session that reviewed it, at `from`. With every place taken
// it waits in the queue like a review you start.
async function reviewNewCommits(pr: Target, from: string) {
  let release: (() => void) | undefined;
  try {
    const { personal, target } = checked(pr);
    if (!/^[0-9a-f]{7,40}$/.test(String(from))) throw new Error("Not a commit.");
    // While its agent works `onward` refuses, which takes no place.
    release = running(target) ? () => {} : reserve(agentLimit());
    if (!release) {
      await wait(target, { from: String(from) });
      return { queued: true };
    }
    updateTag(pullTag(target.owner, target.repository, target.number));
    const data = await pull(personal, target.owner, target.repository, target.number);
    if (!data) throw new Error("Pull request not found.");
    const main = { ...target, ...data };
    const group = await withCompanions(personal, main);
    await onward(main, String(from), group.length > 1 ? group : undefined);
  } catch (error) {
    return failed(error);
  } finally {
    release?.();
  }
}

// What you type in the agent's terminal, and the size of the terminal on your page.
async function typeInto(pr: Target, text: string) {
  type(named(pr), String(text).slice(0, 100_000));
}

async function resizeTerminal(pr: Target, columns: number, rows: number) {
  if (Number.isInteger(columns) && Number.isInteger(rows) && columns > 1 && rows > 1 && columns < 1000 && rows < 1000)
    resize(named(pr), columns, rows);
}

// What waits for your review and you have not dealt with. Asked for by every open page.
async function reviewRequests() {
  const sessions = new Map(
    active().flatMap((session) =>
      [session.pull, ...(session.also ?? [])].map((name) => [name.toLowerCase(), session] as const),
    ),
  );
  return {
    // A request pops up in the browser only where a rule asks for it; all of them are in the bell.
    requests: waiting().map((request) => {
      const target = pullOf(request.pull);
      return {
        ...request,
        pop: Boolean(target) && notifying(target!, request.author).includes("app"),
        // An agent already on it: an automation started it, or you did elsewhere.
        session: sessions.get(request.pull.toLowerCase()),
        queued: Boolean(target) && queued(target!),
      };
    }),
    notices: notices(),
  };
}

async function dismissNotice(id: number) {
  dropNotice(Number(id));
}

// Ready to merge, then what waits on you (changes asked, a conflict, red checks), then the rest, drafts last.
const rank = (row: Mine) =>
  ready(row)
    ? 0
    : row.verdict === "draft"
      ? 3
      : row.verdict === "changes" || row.conflict || row.checks === "failing"
        ? 1
        : 2;

// What the sidebar lists under its pages: the reviews you owe, your own pull requests and the agent runs in
// progress. All of it is on this machine, so asking often costs GitHub nothing.
async function live() {
  const known = await heads();
  const done = new Map(reviewed().map((row) => [row.pull, row]));
  const list = markers();
  return {
    now: Date.now(),
    // A request you set aside is not one you owe, until its pull request gets a new commit. Nor is one that
    // a title marker keeps out of "Needs review".
    reviews: requested()
      .filter((row) => !stillHidden(row.pull, known[row.pull.toLowerCase()]?.sha))
      .filter((row) => !marking(row.title, row.pull.split("#")[0], list).some((marker) => marker.keepOut))
      .map((row) => ({ ...row, agent: agentState(pullOf(row.pull)!, done) ?? "none" })),
    // Your own open pull requests as the watcher last saw them, the ones that need you first.
    mine: (lastSeen() ?? [])
      .map((row) => ({ ...row, ready: ready(row) }))
      .toSorted((a, b) => rank(a) - rank(b)),
    // A scan's session is listed with its scan.
    sessions: active()
      .filter((session) => !session.pull.startsWith("-/"))
      .map((session) => ({ ...session, ...known[session.pull] })),
    scans: [
      ...listScans().map((scan) => ({ ...scan, kind: "scan" as const, ...scanSession(scan.id) })),
      ...listRepairs().map((repair) => ({ ...repair, kind: "repair" as const, ...repairSession(repair.id) })),
    ]
      .filter((run) => run.state === "running" || run.state === "queued" || run.live)
      .toSorted((a, b) => b.at.localeCompare(a.at))
      .map(({ id, kind, repository, note, state }) => ({
        id,
        kind,
        repository,
        note: state === "running" || state === "queued" ? note : "The session waits for you",
        busy: state === "running",
      })),
  };
}

async function dismissRequest(pull: string) {
  const target = pullOf(String(pull));
  if (target) dismissed(target);
  else dismiss(String(pull));
}

// What the bell showed, not all there is: a request or notice that came in since stays.
async function dismissAll(pulls: string[], ids: number[]) {
  pulls.forEach((pull) => {
    const target = pullOf(String(pull));
    if (target) dismissed(target);
    else dismiss(String(pull));
  });
  ids.forEach((id) => dropNotice(Number(id)));
}

// Approves a pull request as it is now, with no comment, straight from its notification.
async function approveRequest(pr: Target) {
  try {
    const { personal, target } = checked(pr);
    updateTag(pullTag(target.owner, target.repository, target.number));
    const data = await pull(personal, target.owner, target.repository, target.number);
    if (!data) throw new Error("Pull request not found.");
    const out = { event: "APPROVE" as const, body: "", comments: [] };
    const url = await submit(personal, target, { commit: data.sha, ...out });
    try {
      markSent(target, url, out);
    } catch {}
    dealt(target);
    updateTag(TAG);
    expire();
  } catch (error) {
    return failed(error);
  }
}

// The commits and the diff pushed after the commit a review was written at.
async function changesSince(pr: Target, from: string, to: string) {
  try {
    const { personal, target } = checked(pr);
    if (![from, to].every((commit) => /^[0-9a-f]{7,40}$/.test(String(commit)))) throw new Error("Not a commit.");
    return await since(personal, target.owner, target.repository, from, to);
  } catch (error) {
    return failed(error);
  }
}

// The events of a day, week or month of the Activity page with their words, which the page itself leaves out.
async function activityFeed(org: string | undefined, from: number, to: number, bots: boolean) {
  try {
    const personal = token();
    if (!personal) throw new Error("Run `gh auth login`, or set GITHUB_TOKEN.");
    if (![from, to].every(Number.isFinite)) throw new Error("Not a time.");
    const { events } = await orgActivity(personal, typeof org === "string" ? org : undefined);
    return feedOf(events, from, to, bots === true, new Date());
  } catch (error) {
    return failed(error);
  }
}

// A changed file as it is at the head of the pull request, to show the lines around a hunk.
async function mentionable(pr: Target, query: string) {
  const { personal, target } = checked(pr);
  return people(personal, target.owner, target.repository, String(query).slice(0, 40));
}

async function fileAt(pr: Target, path: string, sha: string) {
  try {
    const { personal, target } = checked(pr);
    if (!/^[0-9a-f]{40}$/.test(String(sha))) throw new Error("Not a commit.");
    if (
      typeof path !== "string" ||
      !path ||
      path.length > 1000 ||
      path.split("/").some((part) => !part || part === "..")
    )
      throw new Error("Not a file.");
    return { lines: await fileLines(personal, target.owner, target.repository, path, sha) };
  } catch (error) {
    return failed(error);
  }
}

// The bug finder runs an agent on this machine, like a review.
async function scan(ask: {
  repositories: string[];
  branch: string;
  focus: string[];
  extra: string;
  agent?: string;
  model: string;
  effort: string;
}) {
  try {
    const repositories = [...new Set((Array.isArray(ask.repositories) ? ask.repositories : []).map(String))].slice(
      0,
      5,
    );
    if (!repositories.length) throw new Error("Pick a repository.");
    for (const repository of repositories)
      startScan({
        repository,
        branch: String(ask.branch ?? "").trim(),
        focus: (Array.isArray(ask.focus) ? ask.focus : []).map(String),
        extra: String(ask.extra ?? "")
          .trim()
          .slice(0, 4000),
        agent: ask.agent ? String(ask.agent) : undefined,
        model: String(ask.model),
        effort: String(ask.effort),
      });
  } catch (error) {
    return failed(error);
  }
}

async function askLimits() {
  try {
    await checkLimits();
  } catch (error) {
    return { error: error instanceof Error ? error.message.split("\n")[0] : "Claude Code did not answer." };
  }
}

async function askAgyLimits() {
  try {
    await checkAgyLimits();
  } catch (error) {
    return { error: error instanceof Error ? error.message.split("\n")[0] : "Antigravity CLI did not answer." };
  }
}

async function askCodexLimits() {
  try {
    await checkCodexLimits();
  } catch (error) {
    return { error: error instanceof Error ? error.message.split("\n")[0] : "Codex did not answer." };
  }
}

async function usageLimits() {
  const claude = limits("claude");
  const antigravity = limits("antigravity");
  const codex = limits("codex");
  const installed = new Set(availableProviders());
  const providers = (["claude", "antigravity", "codex"] as const).filter(
    (name) =>
      installed.has(name) ||
      (name === "claude" ? claude : name === "antigravity" ? antigravity : codex).length > 0,
  );
  return { now: Date.now(), providers, claude, antigravity, codex };
}

async function endScan(id: number) {
  stopScan(id);
}

async function dropScan(id: number) {
  await forgetScan(id);
}

// The agent session of a scan or a repair: its state, going on with it in a terminal, and ending it.
type Run = "scan" | "repair";
async function runStatus(kind: Run, id: number) {
  if (kind === "repair") return repairSession(Number(id));
  const { scanning, ...rest } = scanSession(Number(id));
  return { working: scanning, ...rest };
}

async function goOnRun(kind: Run, id: number) {
  try {
    await (kind === "repair" ? continueRepair : continueScan)(Number(id));
  } catch (error) {
    return failed(error);
  }
}

async function closeRun(kind: Run, id: number) {
  (kind === "repair" ? endRepairSession : endScanSession)(Number(id));
}

// Repairs of findings, each an agent on a branch of its own: all of them together, or one by one.
async function repair(ids: number[], together: boolean, model: string, effort: string, agent?: string) {
  try {
    startRepairs(
      (Array.isArray(ids) ? ids : []).map(Number).slice(0, 50),
      Boolean(together),
      String(model),
      String(effort),
      agent ? String(agent) : undefined,
    );
  } catch (error) {
    return failed(error);
  }
}

async function endRepair(id: number) {
  stopRepair(Number(id));
}

async function dropRepair(id: number) {
  await forgetRepair(Number(id));
}

// A file a finding points at, as it would be with the suggested fix, to show the lines around it.
async function findingFile(id: number, file: string) {
  const finding = findings().find((item) => item.id === Number(id));
  const lines = finding && fixedFile(finding, String(file));
  return lines ? { lines } : { error: "The worktree of this scan no longer holds the file." };
}

async function placeFinding(id: number, status: string) {
  try {
    moveFinding(id, status);
  } catch (error) {
    return failed(error);
  }
}

// How many agents may work at once, on this machine.
async function agentsAtOnce() {
  return agentLimit();
}

async function keepAgentsAtOnce(most: number) {
  if (!Number.isInteger(most) || most < 1 || most > 20) return;
  setAgentLimit(most);
  freed();
}

// Days without an update before a pull request counts as stale.
async function staleAfter() {
  return staleDays();
}

async function keepStaleAfter(days: number) {
  if (Number.isInteger(days) && days >= 1 && days <= 365) setStaleDays(days);
}

// The regex that groups the reviews table. Empty for no groups.
async function groupBy() {
  return groupPattern();
}

async function keepGroupBy(pattern: string) {
  try {
    setGroupPattern(cleanGroupPattern(pattern));
  } catch (error) {
    return failed(error);
  }
}

// Review requests you set aside from "Needs review", and back. Kept on this machine: nothing goes to GitHub.
async function hideRequests(rows: { pull: string; sha: string }[]) {
  for (const { pull, sha } of rows) if (pullOf(String(pull)) && typeof sha === "string" && sha) hide(pull, sha);
}

async function showRequests(pulls: string[]) {
  for (const pull of pulls) if (pullOf(String(pull))) unhide(pull);
}

// Rules live on this machine and start programs on it, like the reviews themselves.
async function keepRule(rule: Partial<Rule>) {
  try {
    saveRule(rule);
  } catch (error) {
    return failed(error);
  }
}

async function dropRule(id: number) {
  removeRule(id);
}

async function keepMarker(marker: Partial<Marker>) {
  try {
    saveMarker(marker);
  } catch (error) {
    return failed(error);
  }
}

async function dropMarker(id: number) {
  removeMarker(id);
}

// Jira trackers hold a token: it is stored here, and never sent back to the page.
async function keepTracker(tracker: Partial<Tracker>) {
  try {
    saveTracker(tracker);
  } catch (error) {
    return failed(error);
  }
}

async function dropTracker(id: number) {
  removeTracker(id);
}

async function keepPin(pin: Partial<Pin>) {
  try {
    savePin(pin);
  } catch (error) {
    return failed(error);
  }
}

async function dropPin(id: number) {
  removePin(id);
}

// Finds the pinned SHA in the file as it is on the deploy repository's default branch.
async function checkPin(input: Partial<Pin>): Promise<{ sha: string } | { error: string }> {
  try {
    const pin = cleanPin(input);
    const personal = token();
    if (!personal) return { error: "Run `gh auth login`, or set GITHUB_TOKEN." };
    const text = await githubReads(personal).file(pin.deploy, pin.file);
    if (text === undefined) return { error: `${pin.file} is not in ${pin.deploy}.` };
    const found = pinnedSha(text, pin);
    return found ? { sha: `${found.sha}, line ${found.line}` } : { error: `${pin.file} has no SHA of ${pin.source}.` };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "GitHub did not answer." };
  }
}

// Signs in to Jira with the form as it is. An empty token is the stored one. The answer is a name or a status.
async function testTracker(input: Partial<Tracker>): Promise<{ ok: string } | { error: string }> {
  try {
    const stored = input.id === undefined ? undefined : trackers().find((tracker) => tracker.id === Number(input.id));
    return { ok: await connected({ ...cleanTracker(input, stored), id: 0 }) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Jira did not answer." };
  }
}

// Done with a pull request: its session ends, and its worktree goes once the session has closed.
async function finishReview(pr: Target) {
  try {
    const { target } = checked(pr);
    stop(target);
    for (let tries = 0; tries < 20 && (await status(target)).live; tries++)
      await new Promise((done) => setTimeout(done, 250));
    await cleanup(target);
  } catch (error) {
    return failed(error);
  }
}

async function deleteWorktree(pr: Target) {
  try {
    await cleanup(checked(pr).target);
  } catch (error) {
    return failed(error);
  }
}

export {
  activityFeed,
  agentsAtOnce,
  askAgyLimits,
  askCodexLimits,
  askLimits,
  keepAgentsAtOnce,
  closeRun,
  findingFile,
  goOnRun,
  runStatus,
  repair,
  endRepair,
  dropRepair,
  fileAt,
  mentionable,
  live,
  fresh,
  mergePull,
  setPullState,
  changesSince,
  dropRule,
  dropScan,
  endScan,
  placeFinding,
  scan,
  keepRule,
  approveRequest,
  dismissAll,
  dismissRequest,
  reviewRequests,
  dismissNotice,
  changePull,
  deleteWorktree,
  finishReview,
  keepDraft,
  refresh,
  resizeTerminal,
  resumeSession,
  reviewNewCommits,
  reviewStatus,
  cancelQueued,
  checkPin,
  dropPin,
  dropTracker,
  keepPin,
  keepTracker,
  testTracker,
  dropMarker,
  keepMarker,
  groupBy,
  hideRequests,
  keepGroupBy,
  keepStaleAfter,
  showRequests,
  staleAfter,
  startReview,
  startReviewTogether,
  stopReview,
  submitReview,
  typeInto,
  usageLimits,
};
