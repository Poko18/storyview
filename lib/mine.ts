import { db } from "./db.ts";
import type { Happening } from "./happenings.ts";

// One of your open pull requests as the watcher last saw it: enough to tell what changed since, and for the
// sidebar to say where it stands. `reviewers` is the latest answer of each who reviewed, by login.
type Mine = {
  pull: string;
  title: string;
  verdict: string;
  checks: string;
  unresolved: number;
  // Null while GitHub has not worked out whether it merges.
  conflict: boolean | null;
  reviewers: Record<string, string>;
};

// Nothing stands between it and the merge button: approved, checks green or none, known to merge, no open thread.
const ready = (row: Mine) =>
  row.verdict === "approved" &&
  (row.checks === "passing" || row.checks === "none") &&
  row.conflict === false &&
  row.unresolved === 0;

const said: Record<string, [Happening, string]> = {
  APPROVED: ["approved", "approved"],
  CHANGES_REQUESTED: ["changes", "requested changes"],
  COMMENTED: ["commented", "commented"],
};

// What happened to a pull request between two looks, each with the kind of thing it is. One seen for the
// first time has none: what it had then is not news.
function news(before: Mine | undefined, now: Mine): { event: Happening; text: string }[] {
  if (!before) return [];
  const parts = Object.entries(now.reviewers).flatMap(([login, state]) =>
    said[state] && before.reviewers[login] !== state
      ? [{ event: said[state][0], text: `${login} ${said[state][1]}` }]
      : [],
  );
  // A second comment by the same reviewer leaves their state as it was. The threads it opened still count.
  const opened = now.unresolved - before.unresolved;
  if (opened > 0 && !parts.length)
    parts.push({ event: "commented", text: `${opened} new open thread${opened > 1 ? "s" : ""}` });
  if (now.checks === "failing" && before.checks !== "failing") parts.push({ event: "failing", text: "checks failing" });
  if (now.conflict && !before.conflict) parts.push({ event: "conflict", text: "merge conflict" });
  // Right after a push a commit has no checks yet, which reads the same as a repository without any.
  const unchecked = now.checks === "none" && before.checks !== "none";
  if (ready(now) && !ready(before) && !unchecked) parts.push({ event: "ready", text: "ready to merge" });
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

export { lastSeen, news, ready, saveSeen, sentence };
export type { Mine };
