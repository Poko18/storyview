import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import type { Target } from "./agents.ts";

// The app's local database: one SQLite file in the git-ignored `data` folder. All SQL lives in this file,
// so the storage can change in one place (docs/local-database.md).
const store = globalThis as { storyviewDb?: DatabaseSync };

// Older installs keep it in the app's data/ folder. It comes along as one consistent copy (`VACUUM INTO`
// takes in its log of recent writes, also while another process has it open), made under a name of its own
// and renamed into place, so a crash or a second process never leaves half a file. The old one stays. Where
// it cannot be copied, it is used where it is, and the next start tries again.
function moveOld(file: string) {
  // The app runs from its checkout; the skill's script from anywhere, so also from where this file is.
  const here = (() => {
    try {
      return path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
    } catch {
      return process.cwd();
    }
  })();
  const old = [process.cwd(), here].map((root) => path.join(root, "data", "storyview.db")).find(existsSync);
  if (!old) return file;
  const moving = `${file}.${process.pid}`;
  try {
    const source = new DatabaseSync(old, { timeout: 5000 });
    source.exec(`VACUUM INTO '${moving.replaceAll("'", "''")}'`);
    source.close();
    if (!existsSync(file)) renameSync(moving, file);
    return file;
  } catch {
    return old;
  } finally {
    rmSync(moving, { force: true });
  }
}

function db() {
  if (store.storyviewDb) return store.storyviewDb;
  // Beside the agents' worktrees, so every checkout of the app and the skill share it. STORYVIEW_DB moves
  // the file, and ":memory:" keeps it out of the disk for tests.
  const home = path.join(homedir(), ".storyview", "storyview.db");
  if (!process.env.STORYVIEW_DB) mkdirSync(path.dirname(home), { recursive: true });
  const file = process.env.STORYVIEW_DB || (existsSync(home) ? home : moveOld(home));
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
    -- Pull requests that wait for your review, as "owner/repository#number". The row with an empty
    -- name says the first check has run.
    CREATE TABLE IF NOT EXISTS requests (
      pull TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      url TEXT NOT NULL,
      at TEXT NOT NULL,
      seen INTEGER NOT NULL        -- 1 once you dealt with it, or it was there before the app watched
    );
    -- What a rule asked to be told in the app, beside the requests in the bell. See lib/notify.ts.
    CREATE TABLE IF NOT EXISTS notices (
      id INTEGER PRIMARY KEY,
      pull TEXT NOT NULL,
      title TEXT NOT NULL,
      text TEXT NOT NULL,
      at TEXT NOT NULL
    );
    -- Tokens an agent session used, per model. See lib/usage.ts.
    CREATE TABLE IF NOT EXISTS usage (
      session TEXT NOT NULL,
      model TEXT NOT NULL,
      pull TEXT NOT NULL,          -- "owner/repository#number"
      input INTEGER NOT NULL,
      output INTEGER NOT NULL,
      write5m INTEGER NOT NULL,    -- written to the cache for five minutes
      write1h INTEGER NOT NULL,    -- written to the cache for an hour
      read INTEGER NOT NULL,       -- read from the cache
      at TEXT NOT NULL,            -- time of the last answer
      PRIMARY KEY (session, model)
    );
    -- Runs of the bug finder and what they found. See lib/findings.ts.
    CREATE TABLE IF NOT EXISTS scans (
      id INTEGER PRIMARY KEY,
      repository TEXT NOT NULL,
      branch TEXT NOT NULL,        -- empty for the default branch
      focus TEXT NOT NULL,
      state TEXT NOT NULL,
      note TEXT NOT NULL,
      tools INTEGER NOT NULL,
      at TEXT NOT NULL
    );
    -- An agent that fixes findings on a branch of its own. See lib/findings.ts.
    CREATE TABLE IF NOT EXISTS repairs (
      id INTEGER PRIMARY KEY,
      repository TEXT NOT NULL,
      branch TEXT NOT NULL,        -- the branch it starts from, empty for the default branch
      findings TEXT NOT NULL,      -- their ids as JSON
      state TEXT NOT NULL,         -- queued, running, done or failed
      note TEXT NOT NULL,
      tools INTEGER NOT NULL,
      at TEXT NOT NULL,
      session TEXT NOT NULL,
      sha TEXT NOT NULL,           -- the commit it starts from
      model TEXT NOT NULL,
      effort TEXT NOT NULL,
      results TEXT NOT NULL        -- what became of each finding, as JSON
    );
    CREATE TABLE IF NOT EXISTS findings (
      id INTEGER PRIMARY KEY,
      scan INTEGER NOT NULL,
      repository TEXT NOT NULL,
      branch TEXT NOT NULL,
      kind TEXT NOT NULL,
      severity TEXT NOT NULL,
      title TEXT NOT NULL,
      file TEXT NOT NULL,
      line INTEGER NOT NULL,
      detail TEXT NOT NULL,
      suggestion TEXT NOT NULL,
      more TEXT NOT NULL DEFAULT '{}', -- impact, steps and fixes as JSON
      status TEXT NOT NULL,        -- new, kept, fixed or dismissed
      at TEXT NOT NULL
    );
    -- What GitHub last answered, per question. See lib/kept.ts.
    CREATE TABLE IF NOT EXISTS github (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,         -- as JSON
      at INTEGER NOT NULL          -- milliseconds since 1970, or 0 once it counts as old
    );
    -- How much of the Claude subscription is used, per window, as Claude Code last reported it.
    CREATE TABLE IF NOT EXISTS limits (
      window TEXT PRIMARY KEY,     -- five_hour, seven_day and the like
      used REAL NOT NULL,          -- from 0 to 1
      resets INTEGER NOT NULL,     -- seconds since 1970
      at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS rules (
      id INTEGER PRIMARY KEY,
      rule TEXT NOT NULL           -- as JSON, see lib/rules.ts
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL          -- as JSON
    );
    CREATE TABLE IF NOT EXISTS markers (
      id INTEGER PRIMARY KEY,
      marker TEXT NOT NULL         -- as JSON, see lib/markers.ts
    );
    CREATE TABLE IF NOT EXISTS trackers (
      id INTEGER PRIMARY KEY,
      tracker TEXT NOT NULL        -- as JSON, see lib/trackers.ts; holds a Jira token
    );
    CREATE TABLE IF NOT EXISTS pins (
      id INTEGER PRIMARY KEY,
      pin TEXT NOT NULL            -- as JSON, see lib/pins.ts
    );
    CREATE TABLE IF NOT EXISTS hidden (
      pull TEXT PRIMARY KEY,       -- "owner/name#1", lower case: a review request you set aside
      sha TEXT NOT NULL,           -- its head then: a new commit brings it back
      at INTEGER NOT NULL
    );
  `);
  // A table made before the column existed. SQLite has no "add if missing", so a second try fails and is ignored.
  try {
    opened.exec("ALTER TABLE findings ADD COLUMN more TEXT NOT NULL DEFAULT '{}'");
  } catch {}
  // The agent session of a scan, the commit it read and how it was started, to go on with it later.
  for (const column of ["session", "sha", "model", "effort", "agent"])
    try {
      opened.exec(`ALTER TABLE scans ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
    } catch {}
  try {
    opened.exec("ALTER TABLE repairs ADD COLUMN agent TEXT NOT NULL DEFAULT ''");
  } catch {}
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
    .prepare(
      // Also for a pull request that has no row yet, so a start that failed leaves its reason.
      `INSERT INTO reviews (owner, repository, number, log) VALUES (?, ?, ?, ?)
       ON CONFLICT (owner, repository, number) DO UPDATE SET log = coalesce(log, '') || excluded.log`,
    )
    .run(...at(pull), line + "\n");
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

// How many agents may work at once. More reviews wait in the queue, the longest waiting first.
const agentLimit = () =>
  Number(
    (db().prepare("SELECT value FROM settings WHERE key = 'agents'").get() as { value: string } | undefined)?.value ?? 5,
  );
const setAgentLimit = (most: number) =>
  db().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('agents', ?)").run(String(most));

// Days without an update before a pull request counts as stale.
const staleDays = () =>
  Number(
    (db().prepare("SELECT value FROM settings WHERE key = 'stale'").get() as { value: string } | undefined)?.value ?? 30,
  );
const setStaleDays = (days: number) =>
  db().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('stale', ?)").run(String(days));

// The regex that groups the reviews table. Empty for no groups.
const groupPattern = () =>
  (db().prepare("SELECT value FROM settings WHERE key = 'group'").get() as { value: string } | undefined)?.value ?? "";
const setGroupPattern = (pattern: string) =>
  db().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('group', ?)").run(pattern);

export {
  agentLimit,
  appendLog,
  db,
  groupPattern,
  read,
  reviewed,
  setAgentLimit,
  setGroupPattern,
  setStaleDays,
  staleDays,
  write,
};
