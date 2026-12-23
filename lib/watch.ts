import "server-only";
import {
  due,
  enqueue,
  onFree,
  onward,
  prune,
  queued,
  ranIn,
  requeue,
  running,
  start,
  startTogether,
  type Queued,
} from "@/lib/agent";
import { pullName } from "@/lib/agents";
import { pullOf, type Target } from "@/lib/agents";
import { agentLimit, appendLog } from "@/lib/db";
import { adopt, expire, unread, warm } from "@/lib/kept";
import { freshPull, list, orgActivity, pullViews, token, viewer } from "@/lib/github";
import { notifyingMine, starter } from "@/lib/rules";
import { lastSeen, news, ready, saveSeen, sentence, type Mine } from "@/lib/mine";
import { tell } from "@/lib/notify";
import { record, type Request } from "@/lib/requests";

// Pre-warms the Reviews table cache without counting as a page visit, so opening Reviews shows fresh rows at once.
async function warmViews(personal: string) {
  const me = await unread(() => viewer(personal));
  await unread(() => pullViews(personal, me.owners.map((owner) => owner.login), true));
}

// Your own open pull requests, compared with the last look. What changed is told where your rules for your own
// pull requests ask.
async function checkMine(personal: string) {
  const me = await unread(() => viewer(personal));
  const { rows } = await list(personal, "is:open author:@me", 100);
  const before = lastSeen();
  const seen = new Map(before?.map((row) => [row.pull.toLowerCase(), row]));
  const now = rows.map((row): Mine => {
    const last = seen.get(`${row.repository}#${row.number}`.toLowerCase());
    return {
      pull: `${row.repository}#${row.number}`,
      title: row.title,
      verdict: row.verdict,
      checks: row.checks,
      unresolved: row.unresolved,
      said: row.said,
      // While GitHub works it out again (after any push to either branch), a conflict it told stays told, and
      // one ready to merge stays ready, so neither is told twice. Anything else waits for its word.
      conflict: row.unsettled ? (last?.conflict ?? false) : row.conflict,
      settled: row.unsettled ? Boolean(last && ready(last)) : true,
    };
  });
  if (before)
    for (const row of now) {
      const target = pullOf(row.pull);
      if (!target) continue;
      const parts = news(seen.get(row.pull.toLowerCase()), row).map((part) => ({
        ...part,
        where: notifyingMine(target, part.event),
      }));
      // Each channel hears only what its rules asked for.
      for (const channel of ["mac", "app"] as const) {
        const told = parts.filter((part) => part.where.includes(channel));
        if (told.length) tell(target, me.login, row.title, sentence(told), true, [channel]);
      }
    }
  saveSeen(now);
}

let lastAsked: string | undefined;
let account: { personal: string; login: string } | undefined;

type Found = { number: number; title: string; html_url: string; repository_url: string; user: { login: string } };

// Every open request for your review, or nothing when GitHub did not give all of them: a missing one would count
// as withdrawn, and arrive again, with its notification and its automatic review, the next time.
async function requests(personal: string) {
  const found = new Map<string, Found>();
  let total: number | undefined;
  // ponytail: the search ends at 1000 results, so past that the newest are not seen. The oldest come first, so one that arrives in between moves none.
  for (let page = 1; page <= 10; page++) {
    const response = await fetch(
      `https://api.github.com/search/issues?per_page=100&sort=created&order=asc&page=${page}&q=` +
        encodeURIComponent("is:open is:pr archived:false review-requested:@me"),
      { headers: { Authorization: `Bearer ${personal}`, Accept: "application/vnd.github+json" }, cache: "no-store" },
    );
    if (!response.ok) return;
    const answer = (await response.json()) as { items: Found[]; incomplete_results: boolean; total_count: number };
    // One that left in between moves the rest up a place, and the next page would skip one.
    if (answer.incomplete_results || (total ??= answer.total_count) !== answer.total_count) return;
    for (const item of answer.items) found.set(item.html_url, item);
    if (answer.items.length < 100) break;
  }
  return [...found.values()];
}

async function check() {
  const personal = token();
  if (!personal) return;
  const [me, items] = await Promise.all([
    unread(() => viewer(personal)).catch(() => undefined),
    requests(personal),
  ]);
  if (!items) return;
  if (me) account = { personal, login: me.login };
  // Whose requests these are is not known, and those of another account would all count as new.
  if (account?.personal !== personal) return;
  const at = new Date().toISOString();
  const asked = items.map((item) => ({
    pull: `${item.repository_url.split("/").slice(-2).join("/")}#${item.number}`,
    title: item.title,
    author: item.user.login,
    url: item.html_url,
    at,
  }));
  const arrived = record(asked, account.login);
  const signature = asked
    .map((item) => item.pull.toLowerCase())
    .toSorted()
    .join("\n");
  if (signature !== lastAsked) {
    if (lastAsked !== undefined) expire("views:");
    lastAsked = signature;
    void warmViews(personal).catch(() => {});
    warm();
  }
  for (const request of arrived) {
    const { target } = planned(request);
    if (target) tell(target, request.author, request.title, `${request.author} asks for your review`, false);
  }
  // A review you queued yourself keeps its own choice; a rule does not replace it.
  for (const plan of arrived.map(planned)) {
    if (plan.choice && !queued(plan.target!)) enqueue(plan.target!, { ...plan.choice, unattended: true });
  }
  const open = new Map(asked.map((request) => [request.pull.toLowerCase(), request]));
  prune((pull) => {
    const request = open.get(pullName(pull).toLowerCase());
    return Boolean(request && planned(request).choice);
  });
}

// Starts the queued reviews, automatic and yours, while fewer agents than the limit are at work. Each one `due`
// hands out leaves the queue at once, so two drains at the same time start none twice. One whose start failed
// waits for the next round, as a freed place would otherwise try it again at once.
const held = new Set<string>();
function drain(round = false) {
  if (round) held.clear();
  const personal = token();
  if (personal)
    for (const { pull, run, release } of due(agentLimit(), (pull) => !held.has(pullName(pull))))
      void begin(personal, pull, run)
        .catch(() => {})
        .finally(release);
}
onFree(drain);

// Whether a rule starts the review of a request by itself, and with what.
function planned(request: Request) {
  const target = pullOf(request.pull);
  return { target, choice: target && starter(target, request.author) };
}

// A start that fails goes back in the queue, to be tried in a later round, twice more: GitHub may just have
// been down. In the queue it is still dropped when you deal with the request. The last failure is written to
// the session log of the pull request, where its page shows it. One merged or closed meanwhile is dropped.
const failed = new Map<string, number>();
async function begin(personal: string, target: Target, run: Queued) {
  try {
    if (!("from" in run) && run.with && run.with.length > 1) {
      const targets = [
        ...new Map(
          [target, ...run.with.map(pullOf).filter((item): item is Target => Boolean(item))].map((item) => [
            pullName(item).toLowerCase(),
            item,
          ]),
        ).values(),
      ];
      if (targets.some(running)) return requeue(target, run);
      const self = await viewer(personal).then(
        (who) => who.login,
        () => "",
      );
      const loaded = (
        await Promise.all(
          targets.map(async (item) => {
            const data = await freshPull(personal, item.owner, item.repository, item.number);
            return data && data.verdict !== "merged" && data.verdict !== "closed" ? { ...item, ...data } : null;
          }),
        )
      ).filter((item) => item !== null);
      if (targets.some(running)) return requeue(target, run);
      if (loaded.length > 1)
        await startTogether(
          loaded,
          run,
          loaded.filter((item) => self && item.author.login === self),
        );
      else if (loaded.length === 1)
        await start(loaded[0], { ...run, with: undefined, mine: Boolean(self && loaded[0].author.login === self) });
      failed.delete(pullName(target));
      return;
    }
    const data = await freshPull(personal, target.owner, target.repository, target.number);
    // Its own session went to work while GitHub was asked: `due` passes it over until that turn ends.
    if (running(target)) return requeue(target, run);
    if (data && data.verdict !== "merged" && data.verdict !== "closed") {
      const pull = { ...target, ...data };
      if ("from" in run) {
        const { run: last } = await ranIn(target);
        let companions: (typeof pull)[] | undefined;
        if (last?.with && last.with.length > 1) {
          const self = pullName(target).toLowerCase();
          const companionTargets = last.with
            .map(pullOf)
            .filter((item): item is Target => item !== undefined && pullName(item).toLowerCase() !== self);
          const others = (
            await Promise.all(
              companionTargets.map(async (item) => {
                const loaded = await freshPull(personal, item.owner, item.repository, item.number).catch(() => null);
                return loaded ? { ...item, ...loaded } : null;
              }),
            )
          ).filter((item) => item !== null);
          if ([target, ...companionTargets].some(running)) return requeue(target, run);
          if (others.length) companions = [pull, ...others];
        }
        await onward(pull, run.from, companions);
      } else {
        await start(pull, run);
      }
    }
    failed.delete(pullName(target));
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    // A session you already have open is no failure, and its log must not end on one. A review you queued
    // yourself still says why it did not start.
    if (why.includes("already open")) {
      if (!run.unattended)
        appendLog(target, JSON.stringify({ kind: "note", text: `The queued review did not start: ${why}` }));
      return;
    }
    const tries = (failed.get(pullName(target)) ?? 0) + 1;
    failed.set(pullName(target), tries);
    if (tries < 3) {
      held.add(pullName(target));
      return enqueue(target, run);
    }
    failed.delete(pullName(target));
    appendLog(target, JSON.stringify({ kind: "error", text: `The queued review did not start: ${why}` }));
  }
}

// Checks once a minute for as long as the server runs. Started once, also across reloads in development.
function watch() {
  adopt();
  const store = globalThis as { storyviewWatch?: NodeJS.Timeout; storyviewMine?: Promise<void> };
  clearInterval(store.storyviewWatch);
  const round = () => {
    void check()
      .catch(() => {})
      .then(() => drain(true));
    const personal = token();
    // One look at a time: two would both compare with the same last look and tell its news twice.
    if (personal && !store.storyviewMine)
      store.storyviewMine = checkMine(personal)
        .catch(() => {})
        .finally(() => (store.storyviewMine = undefined));
    warm();
  };
  store.storyviewWatch = setInterval(round, 60_000);
  round();
  // Three months of activity take GitHub a minute or more to give the first time: read now, so the first visit to
  // Activity does not wait. Not as a visit: kept fresh from then on only while the page is visited.
  const personal = token();
  if (personal) void unread(() => orgActivity(personal)).catch(() => {});
}

export { watch };
