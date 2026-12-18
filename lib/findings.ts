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
  // The agent's session and the commit it read, empty until the agent starts. With the model and effort
  // it ran at, they let you go on with the session in its worktree.
  session: string;
  sha: string;
  agent: string;
  model: string;
  effort: string;
};

const kinds = ["bug", "security", "performance", "improvement", "tests"] as const;
const severities = ["major", "minor", "nit"] as const;
// new: nobody has decided. kept: you want it fixed. fixed: it is. dismissed: not worth it, or not true.
const statuses = ["new", "kept", "fixed", "dismissed"] as const;

// One step of how the code gets to the wrong result, with the lines that show it. `checked` says the
// app found those lines in the file itself, at the commit that was scanned.
type Step = { note: string; file: string; line: number; code: string; checked: boolean };
// A change that would fix it: the lines as they are, and as they should be.
type Fix = { file: string; line: number; before: string; after: string };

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
  // What somebody would notice. With `steps` and `fixes` kept as JSON in the column `more`.
  impact: string;
  steps: Step[];
  fixes: Fix[];
  status: (typeof statuses)[number];
  at: string;
};

// Plain objects: a row of SQLite has no prototype, and such a value cannot go to the page.
const all = <T>(sql: string) => (db().prepare(sql).all() as T[]).map((row) => ({ ...row }));
const scans = () => all<Scan>("SELECT * FROM scans ORDER BY id DESC");
const findings = () =>
  all<Finding & { more: string }>("SELECT * FROM findings ORDER BY id DESC").map(({ more, ...row }): Finding => ({
    ...row,
    impact: "",
    steps: [],
    fixes: [],
    ...JSON.parse(more),
  }));

function openScan(
  repository: string,
  branch: string,
  focus: string,
  model: string,
  effort: string,
  agent = "Claude Code",
) {
  const { lastInsertRowid } = db()
    .prepare(
      "INSERT INTO scans (repository, branch, focus, state, note, tools, at, agent, model, effort) VALUES (?, ?, ?, 'running', '', 0, ?, ?, ?, ?)",
    )
    .run(repository, branch, focus, new Date().toISOString(), agent, model, effort);
  return Number(lastInsertRowid);
}

const noteScan = (id: number, change: Partial<Pick<Scan, "state" | "note" | "tools" | "session" | "sha">>) =>
  void db()
    .prepare(
      "UPDATE scans SET state = coalesce(?, state), note = coalesce(?, note), tools = coalesce(?, tools), session = coalesce(?, session), sha = coalesce(?, sha) WHERE id = ?",
    )
    .run(
      change.state ?? null,
      change.note ?? null,
      change.tools ?? null,
      change.session ?? null,
      change.sha ?? null,
      id,
    );

// What the agent reported, with every value brought to a kind the board knows. Returns how many were kept.
// `quoted` says whether a file of the scanned commit holds the lines a step quotes.
function saveFindings(scan: number, written: unknown, quoted: (file: string, code: string) => boolean = () => false) {
  const { repository, branch } = db().prepare("SELECT repository, branch FROM scans WHERE id = ?").get(scan) as Scan;
  const rows = Array.isArray(written) ? written.filter((row) => row && typeof row === "object" && row.title) : [];
  const pick = <T extends string>(value: unknown, known: readonly T[], other: T) =>
    known.includes(value as T) ? (value as T) : other;
  const text = (value: unknown, most = 4000) => String(value ?? "").slice(0, most);
  const line = (value: unknown) => (Number.isInteger(value) ? (value as number) : 0);
  const list = (value: unknown) =>
    Array.isArray(value) ? value.filter((item) => item && typeof item === "object") : [];
  const add = db().prepare(
    `INSERT INTO findings (scan, repository, branch, kind, severity, title, file, line, detail, suggestion, more, status, at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)`,
  );
  for (const row of rows.slice(0, 50))
    add.run(
      scan,
      repository,
      branch,
      pick(row.kind, kinds, "improvement"),
      pick(row.severity, severities, "minor"),
      text(row.title, 200),
      text(row.file, 500),
      line(row.line),
      text(row.detail),
      text(row.suggestion),
      JSON.stringify({
        impact: text(row.impact, 500),
        steps: list(row.steps)
          .slice(0, 8)
          .map((step): Step => {
            const [file, code] = [text(step.file, 500), text(step.code)];
            return { note: text(step.note, 1000), file, line: line(step.line), code, checked: quoted(file, code) };
          }),
        fixes: list(row.fixes)
          .slice(0, 5)
          .map((fix): Fix => ({
            file: text(fix.file, 500),
            line: line(fix.line),
            before: text(fix.before),
            after: text(fix.after),
          })),
      }),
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

// A scan goes with what it found. Its repairs stay: their branches hold your fixes.
function removeScan(id: number) {
  db().prepare("DELETE FROM findings WHERE scan = ?").run(Number(id));
  db().prepare("DELETE FROM scans WHERE id = ?").run(Number(id));
}

// What a repair did with one finding: fixed in a commit of its branch, or not, and why.
type Result = { finding: number; fixed: boolean; commit: string; note: string };

// An agent that fixes findings of one repository, on a branch of its own cut from the branch they were
// found on. Queued ones wait until fewer than three run.
type Repair = Omit<Scan, "state" | "focus"> & {
  state: "queued" | "running" | "done" | "failed";
  findings: number[];
  results: Result[];
};

const repairs = () =>
  all<Repair & { findings: string; results: string }>("SELECT * FROM repairs ORDER BY id DESC").map((row): Repair => ({
    ...row,
    findings: JSON.parse(row.findings),
    results: JSON.parse(row.results),
  }));

function openRepair(
  repository: string,
  branch: string,
  ids: number[],
  model: string,
  effort: string,
  agent = "Claude Code",
) {
  const { lastInsertRowid } = db()
    .prepare(
      "INSERT INTO repairs (repository, branch, findings, state, note, tools, at, session, sha, agent, model, effort, results) VALUES (?, ?, ?, 'queued', 'Waits for a free place', 0, ?, '', '', ?, ?, ?, '[]')",
    )
    .run(repository, branch, JSON.stringify(ids), new Date().toISOString(), agent, model, effort);
  return Number(lastInsertRowid);
}

const noteRepair = (
  id: number,
  change: Partial<Pick<Repair, "state" | "note" | "tools" | "session" | "sha" | "results">>,
) =>
  void db()
    .prepare(
      "UPDATE repairs SET state = coalesce(?, state), note = coalesce(?, note), tools = coalesce(?, tools), session = coalesce(?, session), sha = coalesce(?, sha), results = coalesce(?, results) WHERE id = ?",
    )
    .run(
      change.state ?? null,
      change.note ?? null,
      change.tools ?? null,
      change.session ?? null,
      change.sha ?? null,
      change.results ? JSON.stringify(change.results) : null,
      id,
    );

const removeRepair = (id: number) => void db().prepare("DELETE FROM repairs WHERE id = ?").run(Number(id));

export {
  findings,
  kinds,
  known,
  moveFinding,
  noteRepair,
  noteScan,
  openRepair,
  openScan,
  removeRepair,
  removeScan,
  repairs,
  saveFindings,
  scans,
};
export type { Finding, Fix, Repair, Result, Scan };
