import "server-only";
import { due, enqueue, prune, start } from "@/lib/agent";
import { pullName } from "@/lib/agents";
import { pullOf, type Target } from "@/lib/agents";
import { appendLog } from "@/lib/db";
import { adopt, warm } from "@/lib/kept";
import { freshPull, token } from "@/lib/github";
import { starter } from "@/lib/rules";
import { tell } from "@/lib/notify";
import { record, type Request } from "@/lib/requests";

async function check() {
  const personal = token();
  if (!personal) return;
  const response = await fetch(
    "https://api.github.com/search/issues?per_page=100&q=" +
      encodeURIComponent("is:open is:pr archived:false review-requested:@me"),
    { headers: { Authorization: `Bearer ${personal}`, Accept: "application/vnd.github+json" }, cache: "no-store" },
  );
  if (!response.ok) return;
  const { items } = (await response.json()) as {
    items: { number: number; title: string; html_url: string; repository_url: string; user: { login: string } }[];
  };
  const at = new Date().toISOString();
  const asked = items.map((item) => ({
    pull: `${item.repository_url.split("/").slice(-2).join("/")}#${item.number}`,
    title: item.title,
    author: item.user.login,
    url: item.html_url,
    at,
  }));
  const arrived = record(asked);
  for (const request of arrived) {
    const { target } = planned(request);
    if (target) tell(target, request.author, request.title, `${request.author} asks for your review`, false);
  }
  // At most five agents at work at once: the other automatic reviews wait their turn, checked every round.
  for (const plan of arrived.map(planned)) if (plan.choice) enqueue(plan.target!, plan.choice);
  const open = new Map(asked.map((request) => [request.pull.toLowerCase(), request]));
  prune((pull) => {
    const request = open.get(pullName(pull).toLowerCase());
    return Boolean(request && planned(request).choice);
  });
  for (const { pull, choice } of due(5 - starting)) void begin(personal, pull, choice).catch(() => {});
}

// Starts handed out and not yet an agent at work: GitHub is being asked for the pull request.
let starting = 0;

// Whether a rule starts the review of a request by itself, and with what.
function planned(request: Request) {
  const target = pullOf(request.pull);
  return { target, choice: target && starter(target, request.author) };
}

// A start that fails goes back in the queue, to be tried in a later round, twice more: GitHub may just have
// been down. In the queue it is still dropped when you deal with the request. The last failure is written to
// the session log of the pull request, where its page shows it.
const failed = new Map<string, number>();
async function begin(personal: string, target: Target, choice: NonNullable<ReturnType<typeof starter>>) {
  starting++;
  try {
    const data = await freshPull(personal, target.owner, target.repository, target.number);
    if (data) await start({ ...target, ...data }, { ...choice, unattended: true });
    failed.delete(pullName(target));
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    // A session you already have open is no failure, and its log must not end on one.
    if (why.includes("already open")) return;
    const tries = (failed.get(pullName(target)) ?? 0) + 1;
    failed.set(pullName(target), tries);
    if (tries < 3) return enqueue(target, choice);
    failed.delete(pullName(target));
    appendLog(target, JSON.stringify({ kind: "error", text: `The automatic review did not start: ${why}` }));
  } finally {
    starting--;
  }
}

// Checks once a minute for as long as the server runs. Started once, also across reloads in development.
function watch() {
  adopt();
  const store = globalThis as { storyviewWatch?: NodeJS.Timeout };
  clearInterval(store.storyviewWatch);
  const round = () => {
    void check().catch(() => {});
    warm();
  };
  store.storyviewWatch = setInterval(round, 60_000);
  round();
}

export { watch };
