import { db } from "./db.ts";
import type { Happening } from "./happenings.ts";

// One of your open pull requests as the watcher last saw it: enough to tell what changed since, and for the
// sidebar to say where it stands.
type Mine = {
  pull: string;
  title: string;
  verdict: string;
  checks: string;
  unresolved: number;
  // When each reviewer or commenter other than you last approved, asked for changes or commented: a newer one is news.
  said?: Record<string, Record<string, string>>;
  // GitHub's last word on a conflict, and whether it has said one yet.
  conflict: boolean;
  settled: boolean;
};

// Nothing stands between it and the merge button: approved, checks green, known to merge, no open thread. No
// checks is not enough: right after a push a commit has none yet.
const ready = (row: Mine) =>
  row.verdict === "approved" && row.checks === "passing" && row.settled && !row.conflict && row.unresolved === 0;

// The same, for one pull request as its page fetches it.
type Page = { verdict: string; checks: string; conflict: boolean | null; threads: { resolved: boolean }[] };
const readyPull = (pull: Page) =>
  ready({
    ...pull,
    pull: "",
    title: "",
    unresolved: pull.threads.filter((thread) => !thread.resolved).length,
    conflict: pull.conflict === true,
    settled: pull.conflict !== null,
  });

const words: Record<string, [Happening, string]> = {
  APPROVED: ["approved", "approved"],
  CHANGES_REQUESTED: ["changes", "requested changes"],
  COMMENTED: ["commented", "commented"],
};

// What happened to a pull request between two looks, each with the kind of thing it is. One seen for the
// first time has none: what it had then is not news.
function news(before: Mine | undefined, now: Mine): { event: Happening; text: string }[] {
  if (!before) return [];
  // Reviews submitted since: GitHub's list of verdicts also changes when a review is requested or the request
  // dropped, with nothing new said. A look saved before these were kept has none to compare with.
  const parts = Object.entries(before.said ? (now.said ?? {}) : {}).flatMap(([by, times]) =>
    Object.keys(words)
      .filter((state) => times[state] && times[state] > (before.said?.[by]?.[state] ?? ""))
      .map((state) => ({ event: words[state][0], text: `${by} ${words[state][1]}` })),
  );
  if (now.checks === "failing" && before.checks !== "failing") parts.push({ event: "failing", text: "checks failing" });
  if (now.conflict && !before.conflict) parts.push({ event: "conflict", text: "merge conflict" });
  if (ready(now) && !ready(before)) parts.push({ event: "ready", text: "ready to merge" });
  return parts;
}

// The parts as one line: "ana approved, ready to merge", or "Checks failing".
const sentence = (parts: { text: string }[]) =>
  parts
    .map((part) => part.text)
    .join(", ")
    .replace(/^(ready|checks|merge)/, (word) => word[0].toUpperCase() + word.slice(1));

// The last look, or null before the first: then nothing is news.
const lastSeen = () => {
  const row = db().prepare("SELECT value FROM settings WHERE key = 'mine'").get() as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as Mine[]) : null;
};
const saveSeen = (rows: Mine[]) =>
  db().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('mine', ?)").run(JSON.stringify(rows));

export { lastSeen, news, ready, readyPull, saveSeen, sentence };
export type { Mine };
