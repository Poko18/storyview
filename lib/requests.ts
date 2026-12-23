import { db } from "./db.ts";

type Request = { pull: string; title: string; author: string; url: string; at: string };

// Takes the pull requests that wait for your review right now, and returns the ones that just arrived. `login`
// is the account they were asked of: another one starts over, or all it was ever asked would count as new.
function record(now: Request[], login = "") {
  const last = db().prepare("SELECT value FROM settings WHERE key = 'requests-of'").get() as { value: string } | undefined;
  if (login && last?.value !== login) {
    if (last) db().exec("DELETE FROM requests");
    db().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('requests-of', ?)").run(login);
  }
  const known = new Set((db().prepare("SELECT pull FROM requests").all() as { pull: string }[]).map((row) => row.pull));
  // The first check ever only learns what is there: a notification is for a request that arrives.
  const first = !known.has("");
  const add = db().prepare("INSERT INTO requests (pull, title, author, url, at, seen) VALUES (?, ?, ?, ?, ?, ?)");
  if (first) add.run("", "", "", "", "", 1);
  const arrived = now.filter((request) => !known.has(request.pull));
  for (const request of arrived)
    add.run(request.pull, request.title, request.author, request.url, request.at, first ? 1 : 0);
  // A request that is gone (reviewed, closed, withdrawn) is forgotten, so asking again notifies again.
  const open = new Set(now.map((request) => request.pull));
  for (const pull of known) if (pull && !open.has(pull)) db().prepare("DELETE FROM requests WHERE pull = ?").run(pull);
  return first ? [] : arrived;
}

// Requests you have not dealt with yet.
const waiting = () =>
  db()
    .prepare("SELECT pull, title, author, url, at FROM requests WHERE seen = 0 ORDER BY at DESC")
    .all()
    // Plain objects: a row of SQLite has no prototype, and such a value cannot go to the page.
    .map((row) => ({ ...row }) as Request);

// Every pull request that waits for your review, the longest known first, dealt with in the bell or not.
const requested = () =>
  db()
    .prepare("SELECT pull, title, author, url, at FROM requests WHERE pull != '' ORDER BY at")
    .all()
    .map((row) => ({ ...row }) as Request);

// Your review of this pull request ("owner/name#1") is requested right now, dealt with or not.
const asked = (pull: string) => Boolean(db().prepare("SELECT 1 FROM requests WHERE pull = ? COLLATE NOCASE").get(pull));

const dismiss = (pull: string) =>
  void db().prepare("UPDATE requests SET seen = 1 WHERE pull = ? COLLATE NOCASE").run(pull);

export { asked, dismiss, record, requested, waiting };
export type { Request };
