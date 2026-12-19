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
  // The last review each reviewer other than you submitted, and when: a newer one is news, also of the same kind.
  said?: Record<string, { at: string; state: string }>;
  // GitHub's last word on a conflict, and whether it has said one yet.
  conflict: boolean;
  settled: boolean;
  reviewers: Record<string, string>;
};

// Nothing stands between it and the merge button: approved, checks green, known to merge, no open thread. No
// checks is not enough: right after a push a commit has none yet.
const ready = (row: Mine) =>
  row.verdict === "approved" && row.checks === "passing" && row.settled && !row.conflict && row.unresolved === 0;

const words: Record<string, [Happening, string]> = {
  APPROVED: ["approved", "approved"],
  CHANGES_REQUESTED: ["changes", "requested changes"],
  COMMENTED: ["commented", "commented"],
};

// What happened to a pull request between two looks, each with the kind of thing it is. One seen for the
// first time has none: what it had then is not news.
function news(before: Mine | undefined, now: Mine): { event: Happening; text: string }[] {
  if (!before) return [];
  const parts = Object.entries(now.reviewers).flatMap(([login, state]) =>
    words[state] && before.reviewers[login] !== state
      ? [{ event: words[state][0], text: `${login} ${words[state][1]}` }]
      : [],
  );
  // A second comment or approval by the same reviewer leaves their state as it was. Its review is still new. A look
  // saved before these were kept has none to compare with.
  if (before.said)
    for (const [by, { at, state }] of Object.entries(now.said ?? {}))
      if (words[state] && at > (before.said[by]?.at ?? "") && !parts.some((part) => part.text.startsWith(`${by} `)))
        parts.push({ event: words[state][0], text: `${by} ${words[state][1]}` });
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

export { lastSeen, news, ready, saveSeen, sentence };
export type { Mine };
