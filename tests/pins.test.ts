import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { pinnedSha, pins, removePin, savePin } = await import("../lib/pins.ts");

const file = [
  "RUN git clone https://github.com/acme/core.git ./ && \\",
  `    git reset --hard ${"a".repeat(40)}`,
  "RUN git clone https://github.com/acme/refine.git ./ && \\",
  `    git reset --hard ${"b".repeat(40)} && \\`,
].join("\n");

test("the pin is the first SHA after the source repository's clone", () => {
  assert.deepEqual(pinnedSha(file, { source: "acme/refine" }), { sha: "b".repeat(40), line: 4 });
  assert.deepEqual(pinnedSha(file, { source: "acme/core" }), { sha: "a".repeat(40), line: 2 });
  assert.deepEqual(pinnedSha(file, { source: "Acme/Core" }), { sha: "a".repeat(40), line: 2 });
  assert.equal(pinnedSha(file, { source: "acme/other" }), undefined);
  assert.deepEqual(pinnedSha(file, { source: "acme/refine", pattern: "hard (a{40})" }), { sha: "a".repeat(40), line: 2 });
  assert.equal(pinnedSha(file, { source: "acme/refine", pattern: "nothing (x+)" }), undefined);
  // A clone without a pin does not take the SHA of the next clone.
  const unpinned = ["RUN git clone https://github.com/acme/refine.git ./", file.split("\n").slice(0, 2).join("\n")].join("\n");
  assert.equal(pinnedSha(unpinned, { source: "acme/refine" }), undefined);
  assert.deepEqual(pinnedSha(unpinned, { source: "acme/core" }), { sha: "a".repeat(40), line: 3 });
});

const pin = { name: "P", source: "acme/refine", deploy: "acme/docker", file: "x/Dockerfile" };

test("a bad pin is refused", () => {
  assert.throws(() => savePin({ ...pin, pattern: "[0-9a-f]{40}" }), /group/i);
  assert.throws(() => savePin({ ...pin, pattern: "(" }), /compile/i);
  assert.throws(() => savePin({ ...pin, source: "refine" }), /owner\/name/);
  assert.throws(() => savePin({ ...pin, file: "/abs" }), /file/i);
  assert.throws(() => savePin({ ...pin, staging: -2 }), /marker/i);
});

test("a pin is saved, read back and removed", () => {
  savePin({ ...pin, branch: " main ", staging: 3 });
  const [saved] = pins();
  assert.deepEqual({ ...saved, id: 0 }, { ...pin, id: 0, branch: "main", staging: 3 });
  removePin(saved.id);
  assert.deepEqual(pins(), []);
});
