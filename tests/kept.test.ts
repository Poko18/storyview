import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { expire, freshness, kept } = await import("../lib/kept.ts");

test("an answer is fetched once, given again while fresh, and given old while a new one is fetched", async () => {
  let calls = 0;
  const load = async () => ++calls;
  assert.equal(await kept("a", 60, load), 1);
  assert.equal(await kept("a", 60, load), 1);
  assert.equal(calls, 1);
  assert.deepEqual([freshness().refreshing, freshness().age], [false, 0]);

  expire();
  assert.equal(await kept("a", 60, load), 1);
  assert.equal(freshness().refreshing, true);
  await new Promise((done) => setTimeout(done, 10));
  assert.deepEqual([await kept("a", 60, load), calls, freshness().refreshing], [2, 2, false]);

  // A failed fetch behind the page leaves the old answer.
  expire();
  const failing = async () => Promise.reject(new Error("down"));
  assert.equal(await kept("a", 60, failing), 2);
  await new Promise((done) => setTimeout(done, 10));
  assert.equal(freshness().error, "down");
  // And the next try waits, so a GitHub that is down is not asked on every draw.
  assert.deepEqual([await kept("a", 60, load), calls], [2, 2]);

  // An answer asked for before a change is kept as old, so the next ask fetches again.
  let release = () => {};
  const slow = () => new Promise<number>((done) => (release = () => done(7)));
  const first = kept("b", 60, slow);
  expire();
  release();
  assert.equal(await first, 7);
  assert.equal(await kept("b", 60, async () => 8), 7);
  await new Promise((done) => setTimeout(done, 10));
  assert.equal(await kept("b", 60, async () => 9), 8);

  // With `wait`, an old answer is not given while GitHub can be asked.
  expire();
  assert.equal(await kept("b", 60, async () => 10, true), 10);
});

test("an answer is kept while `newest` says what it said, and fetched again when that moves or fails", async () => {
  let calls = 0;
  let version = "1";
  const load = async () => ++calls;
  const newest = async () => (version === "down" ? Promise.reject(new Error("down")) : version);
  // Always old, and waited for: every ask goes to `newest`.
  const ask = () => kept("c", -1, load, true, newest);
  assert.deepEqual([await ask(), await ask(), calls], [1, 1, 1]);
  version = "2";
  assert.deepEqual([await ask(), await ask(), calls], [2, 2, 2]);
  version = "down";
  assert.deepEqual([await ask(), calls], [3, 3]);
});
