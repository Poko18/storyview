import { db } from "./db.ts";
import type { View } from "./github.ts";
import { dismiss } from "./requests.ts";

// Review requests you said are not for you. Each stays aside until its pull request gets a new commit.
function hide(pull: string, sha: string) {
  db()
    .prepare("INSERT OR REPLACE INTO hidden (pull, sha, at) VALUES (?, ?, ?)")
    .run(pull.toLowerCase(), sha, Date.now());
  dismiss(pull);
}

const unhide = (pull: string) => void db().prepare("DELETE FROM hidden WHERE pull = ?").run(pull.toLowerCase());

// Still aside: the head is the one it was hidden at, or is not known. Another head shows the pull request, but
// the entry stays: that head can be an old read from the cache, and the next fresh read hides it again.
const asideAt = () =>
  new Map((db().prepare("SELECT pull, sha FROM hidden").all() as { pull: string; sha: string }[]).map((row) => [row.pull, row.sha]));

function stillHidden(pull: string, sha?: string, aside = asideAt()) {
  const at = aside.get(pull.toLowerCase());
  return at !== undefined && (sha === undefined || sha === at);
}

function withHidden(views: View[]): View[] {
  const aside = asideAt();
  return views.map((view) => ({
    ...view,
    rows: view.rows.map((row) =>
      stillHidden(`${row.repository}#${row.number}`, row.sha, aside) ? { ...row, shown: "hidden" as const } : row,
    ),
  }));
}

export { hide, stillHidden, unhide, withHidden };
