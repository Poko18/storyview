import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { appendLog, read, setStaleDays, staleDays, write } = await import("../lib/db.ts");

const pull = { owner: "acme", repository: "api", number: 7 };

test("nothing is stored for a pull request never written", () => {
  assert.equal(read(pull, "review"), null);
});

test("writing twice keeps one row and the last value", () => {
  write(pull, "review", "first");
  write(pull, "review", "second");
  assert.equal(read(pull, "review"), "second");
});

test("writing one column leaves the others", () => {
  write(pull, "draft", "edits");
  assert.equal(read(pull, "review"), "second");
  write(pull, "draft", null);
  assert.equal(read(pull, "draft"), null);
});

test("the log grows line by line and starts over on a new run", () => {
  write(pull, "log", "");
  appendLog(pull, "one");
  appendLog(pull, "two");
  assert.equal(read(pull, "log"), "one\ntwo\n");
  write(pull, "log", "");
  assert.equal(read(pull, "log"), "");
});

test("pull requests do not share rows", () => {
  assert.equal(read({ ...pull, number: 8 }, "review"), null);
});

test("the same pull request in another letter case is the same row", () => {
  assert.equal(read({ owner: "Acme", repository: "API", number: 7 }, "review"), "second");
});

test("a pull request is stale after 30 days until you set another number", () => {
  assert.equal(staleDays(), 30);
  setStaleDays(45);
  assert.equal(staleDays(), 45);
});
