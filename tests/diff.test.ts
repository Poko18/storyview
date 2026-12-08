import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "../lib/diff.ts";

const patch = [
  "@@ -10,3 +20,4 @@ def run():",
  " same",
  "-old",
  "+new",
  "+more",
  " tail",
  "\\ No newline at end of file",
].join("\n");

test("lines get the numbers of the old and the new file", () => {
  const [hunk, same, removed, added, more, tail] = parse(patch);
  assert.equal(hunk.kind, "hunk");
  assert.deepEqual([same.before, same.after], [10, 20]);
  assert.deepEqual([removed.kind, removed.before, removed.after], ["removed", 11, undefined]);
  assert.deepEqual([added.kind, added.before, added.after], ["added", undefined, 21]);
  assert.equal(more.after, 22);
  assert.deepEqual([tail.before, tail.after], [12, 23]);
});

test("a removed line sits at the next line of the new file", () => {
  assert.equal(parse(patch)[2].at, 21);
});

test("the no-newline marker takes no line number", () => {
  const marker = parse(patch).at(-1)!;
  assert.deepEqual([marker.before, marker.after], [undefined, undefined]);
});

test("a second hunk restarts the numbering", () => {
  const lines = parse("@@ -1 +1 @@\n a\n@@ -50,2 +60,2 @@\n b");
  assert.deepEqual([lines[3].before, lines[3].after], [50, 60]);
});
