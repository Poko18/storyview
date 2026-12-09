import { db } from "./db.ts";

// A run of the agent over one branch of a repository, looking for what `focus` names.
type Scan = {
  id: number;
  repository: string;
  branch: string;
  focus: string;
  state: "running" | "done" | "failed";
  // What it is doing, or why it failed.
  note: string;
  tools: number;
  at: string;
};

const kinds = ["bug", "security", "performance", "improvement", "tests"] as const;
const severities = ["major", "minor", "nit"] as const;
// new: nobody has decided. kept: you want it fixed. fixed: it is. dismissed: not worth it, or not true.
const statuses = ["new", "kept", "fixed", "dismissed"] as const;

type Finding = {
  id: number;
  scan: number;
  repository: string;
  branch: string;
  kind: (typeof kinds)[number];
  severity: (typeof severities)[number];
  title: string;
  file: string;
  line: number;
  detail: string;
  suggestion: string;
  status: (typeof statuses)[number];
  at: string;
};

// Plain objects: a row of SQLite has no prototype, and such a value cannot go to the page.
const all = <T>(sql: string) => (db().prepare(sql).all() as T[]).map((row) => ({ ...row }));
const scans = () => all<Scan>("SELECT * FROM scans ORDER BY id DESC");
const findings = () => all<Finding>("SELECT * FROM findings ORDER BY id DESC");

function openScan(repository: string, branch: string, focus: string) {
  const { lastInsertRowid } = db()
    .prepare(
      "INSERT INTO scans (repository, branch, focus, state, note, tools, at) VALUES (?, ?, ?, 'running', '', 0, ?)",
    )
    .run(repository, branch, focus, new Date().toISOString());
  return Number(lastInsertRowid);
}

const noteScan = (id: number, change: Partial<Pick<Scan, "state" | "note" | "tools">>) =>
  void db()
    .prepare(
      "UPDATE scans SET state = coalesce(?, state), note = coalesce(?, note), tools = coalesce(?, tools) WHERE id = ?",
    )
    .run(change.state ?? null, change.note ?? null, change.tools ?? null, id);

// What the agent reported, with every value brought to a kind the board knows. Returns how many were kept.
function saveFindings(scan: number, written: unknown) {
  const { repository, branch } = db().prepare("SELECT repository, branch FROM scans WHERE id = ?").get(scan) as Scan;
  const rows = Array.isArray(written) ? written.filter((row) => row && typeof row === "object" && row.title) : [];
  const pick = <T extends string>(value: unknown, known: readonly T[], other: T) =>
    known.includes(value as T) ? (value as T) : other;
  const add = db().prepare(
    `INSERT INTO findings (scan, repository, branch, kind, severity, title, file, line, detail, suggestion, status, at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)`,
  );
  for (const row of rows.slice(0, 50))
    add.run(
      scan,
      repository,
      branch,
      pick(row.kind, kinds, "improvement"),
      pick(row.severity, severities, "minor"),
      String(row.title).slice(0, 200),
      String(row.file ?? "").slice(0, 500),
      Number.isInteger(row.line) ? row.line : 0,
      String(row.detail ?? "").slice(0, 4000),
      String(row.suggestion ?? "").slice(0, 4000),
      new Date().toISOString(),
    );
  return Math.min(rows.length, 50);
}

// What earlier scans of a repository reported, whatever became of it, so the next scan does not report it again.
const known = (repository: string) =>
  all<Pick<Finding, "file" | "line" | "title">>("SELECT file, line, title, repository FROM findings ORDER BY id DESC")
    .filter((row) => (row as Finding).repository === repository)
    .slice(0, 60);

function moveFinding(id: number, status: string) {
  if (!statuses.includes(status as Finding["status"])) throw new Error("Unknown status.");
  db().prepare("UPDATE findings SET status = ? WHERE id = ?").run(status, Number(id));
}

// A scan goes with what it found.
function removeScan(id: number) {
  db().prepare("DELETE FROM findings WHERE scan = ?").run(Number(id));
  db().prepare("DELETE FROM scans WHERE id = ?").run(Number(id));
}

export { findings, kinds, known, moveFinding, noteScan, openScan, removeScan, saveFindings, scans, severities };
export type { Finding, Scan };
