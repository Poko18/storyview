import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Target } from "./agents.ts";

// The app's local database: one SQLite file in the git-ignored `data` folder. All SQL lives in this file,
// so the storage can change in one place (docs/local-database.md).
const store = globalThis as { storyviewDb?: DatabaseSync };

function db() {
  if (store.storyviewDb) return store.storyviewDb;
  // STORYVIEW_DB moves the file, and ":memory:" keeps it out of the disk for tests.
  const file = process.env.STORYVIEW_DB || path.join(process.cwd(), "data", "storyview.db");
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  // Waits for another process that holds the file, and does not fail at once.
  const opened = new DatabaseSync(file, { timeout: 5000 });
  opened.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS reviews (
      owner TEXT NOT NULL,
      repository TEXT NOT NULL,
      number INTEGER NOT NULL,
      review TEXT,                  -- what the agent wrote, as JSON
      log TEXT NOT NULL DEFAULT '', -- the session, one JSON step per line
      draft TEXT,                   -- your edits on top of the review, as JSON
      sent TEXT,                    -- when and where your review went to GitHub, as JSON
      PRIMARY KEY (owner, repository, number)
    );
  `);
  return (store.storyviewDb = opened);
}

type Column = "review" | "log" | "draft" | "sent";
// GitHub ignores the case of names, so one pull request must not get two rows.
const at = (pull: Target) => [pull.owner.toLowerCase(), pull.repository.toLowerCase(), pull.number] as const;

function read(pull: Target, column: Column) {
  const row = db()
    .prepare(`SELECT ${column} AS value FROM reviews WHERE owner = ? AND repository = ? AND number = ?`)
    .get(...at(pull));
  return (row?.value as string | null | undefined) ?? null;
}

function write(pull: Target, column: Column, value: string | null) {
  db()
    .prepare(
      `INSERT INTO reviews (owner, repository, number, ${column}) VALUES (?, ?, ?, ?)
       ON CONFLICT (owner, repository, number) DO UPDATE SET ${column} = excluded.${column}`,
    )
    .run(...at(pull), value);
}

function appendLog(pull: Target, line: string) {
  db()
    .prepare("UPDATE reviews SET log = log || ? WHERE owner = ? AND repository = ? AND number = ?")
    .run(line + "\n", ...at(pull));
}

// Every pull request the agent has reviewed, with when, and when you last sent a review of it.
const reviewed = () =>
  db()
    .prepare(
      `SELECT owner || '/' || repository || '#' || number AS pull,
              json_extract(review, '$.createdAt') AS reviewedAt, json_extract(sent, '$.at') AS sentAt
       FROM reviews WHERE review IS NOT NULL`,
    )
    .all() as { pull: string; reviewedAt: string; sentAt: string | null }[];

export { appendLog, read, reviewed, write };
