import assert from "node:assert/strict";
import { test } from "node:test";
import { parse, room, span, widen } from "../lib/diff.ts";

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

test("more lines of the file are shown around a hunk, with the numbers of both files", () => {
  const file = Array.from({ length: 40 }, (_, index) => `line ${index + 1}`);
  const lines = parse(patch);
  assert.deepEqual(room(lines, 0), { from: 1, to: 19, shift: 10 });

  const up = widen(lines, file, 0, "up", 3);
  assert.equal(up[0].text, "@@ -7 +17 @@");
  assert.deepEqual(
    up.slice(1, 4).map((line) => [line.before, line.after, line.text, line.more]),
    [
      [7, 17, " line 17", true],
      [8, 18, " line 18", true],
      [9, 19, " line 19", true],
    ],
  );
  assert.deepEqual(room(up, 0), { from: 1, to: 16, shift: 10 });

  // A gap that closes loses its header.
  const all = widen(up, file, 0, "up", 100);
  assert.equal(all[0].text, " line 1");
  assert.equal(all.filter((line) => line.text.startsWith("@@")).length, 0);

  // After the last row: from line 24 of the new file, which is line 13 of the old one.
  const end = lines.length;
  assert.deepEqual(room(lines, end), { from: 24, to: Infinity, shift: 11 });
  const down = widen(lines, file, end, "down", 100);
  assert.deepEqual([down.at(-1)!.before, down.at(-1)!.after, down.length], [29, 40, lines.length + 17]);
  assert.equal(room(down, down.length).from, 41);
});

test("a span of the file keeps the diff's own lines and numbers the rest from both files", () => {
  const file = Array.from({ length: 30 }, (_, index) => `line ${index + 1}`);
  const lines = span(parse(patch), file, 18, 24);
  assert.deepEqual(
    lines.map((line) => [line.kind, line.before, line.after]),
    [
      ["same", 8, 18],
      ["same", 9, 19],
      ["same", 10, 20],
      ["removed", 11, undefined],
      ["added", undefined, 21],
      ["added", undefined, 22],
      ["same", 12, 23],
      ["same", 13, 24],
    ],
  );
  assert.equal(lines[0].text, " line 18");
  assert.equal(lines[3].text, "-old");
});

test("a span to the end of the file keeps the lines deleted there", () => {
  const lines = span(parse("@@ -1,5 +1,3 @@\n a\n b\n c\n-d\n-e"), ["a", "b", "c"], 1, 10);
  assert.deepEqual(lines.map((line) => line.text), [" a", " b", " c", "-d", "-e"]);
});
