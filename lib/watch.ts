import "server-only";
import { execFile } from "node:child_process";
import { start } from "@/lib/agent";
import type { Target } from "@/lib/agents";
import { appendLog } from "@/lib/db";
import { adopt, warm } from "@/lib/kept";
import { freshPull, token } from "@/lib/github";
import { starter } from "@/lib/rules";
import { record, type Request } from "@/lib/requests";

// A notification of the system, so it arrives with no page of the app open.
function announce(request: Request) {
  const text = `${request.author} asks for your review`;
  const done = () => {};
  if (process.platform === "darwin")
    execFile(
      "osascript",
      // The texts go in as arguments, never into the script: a title is somebody else's words.
      [
        "-e",
        "on run argv",
        "-e",
        "display notification (item 1 of argv) with title (item 2 of argv) subtitle (item 3 of argv)",
        "-e",
        "end run",
        request.title,
        "Storyview",
        text,
      ],
      done,
    );
  else if (process.platform === "linux") execFile("notify-send", ["--", `Storyview: ${text}`, request.title], done);
}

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
  const arrived = record(
    items.map((item) => ({
      pull: `${item.repository_url.split("/").slice(-2).join("/")}#${item.number}`,
      title: item.title,
      author: item.user.login,
      url: item.html_url,
      at,
    })),
  );
  arrived.forEach(announce);
  // ponytail: at most three automatic reviews per round, so a week of requests found at startup does not
  // start as many agents at once. The rest are announced only. Queue them if that is ever missed.
  arrived
    .map(planned)
    .filter((plan) => plan.choice)
    .slice(0, 3)
    .forEach((plan) => void begin(personal, plan.target, plan.choice!));
}

// Whether a rule starts the review of a request by itself, and with what.
function planned(request: Request) {
  const [, owner, repository, number] = request.pull.match(/^(.+)\/(.+)#(\d+)$/) ?? [];
  const target = { owner, repository, number: Number(number) };
  return { target, choice: owner ? starter(target, request.author) : undefined };
}

// A start that fails is tried twice more, a minute apart: GitHub may just have been down. The last
// failure is written to the session log of the pull request, where its page shows it.
async function begin(personal: string, target: Target, choice: NonNullable<ReturnType<typeof starter>>, tries = 0) {
  try {
    const data = await freshPull(personal, target.owner, target.repository, target.number);
    if (data) await start({ ...target, ...data }, { ...choice, unattended: true });
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    // A session you already have open is no failure, and its log must not end on one.
    if (why.includes("already open")) return;
    if (tries < 2) setTimeout(() => void begin(token() ?? personal, target, choice, tries + 1), 60_000).unref();
    else appendLog(target, JSON.stringify({ kind: "error", text: `The automatic review did not start: ${why}` }));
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
