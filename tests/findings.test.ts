import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { findings, known, moveFinding, noteScan, openScan, removeScan, saveFindings, scans } =
  await import("../lib/findings.ts");

test("what the agent reports is saved with kinds the board knows, and goes with its scan", () => {
  const id = openScan("acme/api", "", "bug");
  const kept = saveFindings(id, [
    { title: "Off by one", kind: "bug", severity: "major", file: "a.ts", line: 3, detail: "d", suggestion: "s" },
    { title: "Odd", kind: "nonsense", severity: "huge", line: "x" },
    { kind: "bug" },
    "text",
  ]);
  assert.equal(kept, 2);
  const [odd, first] = findings();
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
