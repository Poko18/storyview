import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const {
  findings,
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
} = await import("../lib/findings.ts");

test("what the agent reports is saved with kinds the board knows, and goes with its scan", () => {
  const id = openScan("acme/api", "", "bug", "Sonnet 5.5", "Medium");
  const steps = [{ note: "reads one too many", file: "a.ts", line: 3, code: "i <= n" }, "junk"];
  const fixes = [{ file: "a.ts", line: 3, before: "i <= n", after: "i < n" }];
  const row = {
    title: "Off by one",
    kind: "bug",
    severity: "major",
    file: "a.ts",
    line: 3,
    detail: "d",
    suggestion: "s",
  };
  const quoted = (file: string, code: string) => file === "a.ts" && code === "i <= n";
  const kept = saveFindings(
    id,
    [
      { ...row, impact: "The last row is lost.", steps, fixes },
      { title: "Odd", kind: "nonsense", severity: "huge", line: "x" },
      { kind: "bug" },
      "text",
    ],
    quoted,
  );
  assert.equal(kept, 2);
  const [odd, first] = findings();
  assert.deepEqual(first.steps, [{ note: "reads one too many", file: "a.ts", line: 3, code: "i <= n", checked: true }]);
  assert.deepEqual([first.impact, first.fixes, odd.steps, odd.fixes], ["The last row is lost.", fixes, [], []]);
  assert.deepEqual([first.kind, first.severity, first.line, first.status], ["bug", "major", 3, "new"]);
  assert.deepEqual([odd.kind, odd.severity, odd.line, odd.repository], ["improvement", "minor", 0, "acme/api"]);
  assert.equal(saveFindings(id, "not a list"), 0);

  assert.deepEqual(
    known("acme/api").map((row) => row.title),
    ["Odd", "Off by one"],
  );
  assert.deepEqual(known("acme/web"), []);

  moveFinding(first.id, "kept");
  assert.equal(findings().find((finding) => finding.id === first.id)?.status, "kept");
  assert.throws(() => moveFinding(first.id, "gone"), /Unknown status/);

  noteScan(id, { tools: 4, note: "Read a.ts" });
  noteScan(id, { state: "done" });
  assert.deepEqual([scans()[0].state, scans()[0].tools, scans()[0].note], ["done", 4, "Read a.ts"]);
  removeScan(id);
  assert.deepEqual([scans().length, findings().length], [0, 0]);
});

test("a repair keeps its findings and what became of each, and outlives the scan", () => {
  const scan = openScan("acme/api", "main", "bug", "Sonnet 5.5", "Medium");
  saveFindings(scan, [{ title: "One" }, { title: "Two" }]);
  const ids = findings().map((finding) => finding.id);
  const id = openRepair("acme/api", "main", ids, "Sonnet 5.5", "Medium");
  assert.deepEqual([repairs()[0].state, repairs()[0].findings, repairs()[0].results], ["queued", ids, []]);
  const results = [{ finding: ids[0], fixed: true, commit: "abc1234", note: "Guarded it." }];
  noteRepair(id, { state: "done", results, note: "1 of 2 fixed" });
  assert.deepEqual([repairs()[0].state, repairs()[0].results, repairs()[0].note], ["done", results, "1 of 2 fixed"]);
  removeScan(scan);
  assert.equal(repairs().length, 1);
  removeRepair(id);
  assert.equal(repairs().length, 0);
});
