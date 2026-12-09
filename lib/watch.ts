import "server-only";
import { execFile } from "node:child_process";
import { start } from "@/lib/agent";
import { appendLog } from "@/lib/db";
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
  record(
    items.map((item) => ({
      pull: `${item.repository_url.split("/").slice(-2).join("/")}#${item.number}`,
      title: item.title,
      author: item.user.login,
      url: item.html_url,
      at,
    })),
  ).forEach((request, index) => {
    announce(request);
    // ponytail: at most three automatic reviews per round, so a week of requests found at startup does not
    // start as many agents at once. The rest are announced only. Queue them if that is ever missed.
    if (index < 3) void begin(personal, request);
  });
}

// A rule can start the review of a request by itself. A failure is written to the session log of the
// pull request, where its page shows it.
async function begin(personal: string, request: Request) {
  const [, owner, repository, number] = request.pull.match(/^(.+)\/(.+)#(\d+)$/) ?? [];
  const target = { owner, repository, number: Number(number) };
  const choice = owner && starter(target, request.author);
  if (!choice) return;
  try {
    const data = await freshPull(personal, owner, repository, target.number);
    if (data) await start({ ...target, ...data }, { ...choice, unattended: true });
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    appendLog(target, JSON.stringify({ kind: "error", text: `The automatic review did not start: ${why}` }));
  }
}

// Checks once a minute for as long as the server runs. Started once, also across reloads in development.
function watch() {
  const store = globalThis as { storyviewWatch?: NodeJS.Timeout };
  clearInterval(store.storyviewWatch);
  const round = () => void check().catch(() => {});
  store.storyviewWatch = setInterval(round, 60_000);
  round();
}

export { watch };
