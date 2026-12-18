import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { expire, freshness, kept, unread } = await import("../lib/kept.ts");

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

test("Refresh makes the activity of three months old too, and an hourly answer not", async () => {
  let calls = 0;
  const load = async () => ++calls;
  assert.equal(await kept("activity", 600, load), 1);
  assert.equal(await kept("hourly", 3600, load), 2);
  expire();
  assert.equal(await kept("activity", 600, load), 1);
  assert.equal(await kept("hourly", 3600, load), 2);
  await new Promise((done) => setTimeout(done, 10));
  assert.deepEqual([await kept("activity", 600, load), await kept("hourly", 3600, load), calls], [3, 2, 3]);
});

test("a fetch is given the answer it replaces", async () => {
  const seen: (number | undefined)[] = [];
  const load = async (previous?: number) => (seen.push(previous), (previous ?? 0) + 1);
  assert.equal(await kept("d", -1, load, true), 1);
  assert.equal(await kept("d", -1, load, true), 2);
  assert.deepEqual(seen, [undefined, 1]);
});

test("a secondary rate limit holds back only the fetch that met it", async () => {
  let calls = 0;
  const load = async () => ++calls;
  await kept("e", -1, load, true);
  await kept("f", -1, load, true);
  const limited = async () => Promise.reject(new Error("You have exceeded a secondary rate limit."));
  assert.equal(await kept("e", -1, limited, true), 1);
  assert.deepEqual([await kept("e", -1, load, true), await kept("f", -1, load, true), calls], [1, 3, 3]);
});

test("a read that is not a visit is not kept fresh behind the pages", async () => {
  let calls = 0;
  const load = async () => ++calls;
  await unread(() => kept("g", 60, load));
  expire();
  freshness();
  await new Promise((done) => setTimeout(done, 10));
  assert.equal(calls, 1);
  await kept("g", 60, load);
  freshness();
  await new Promise((done) => setTimeout(done, 10));
  assert.equal(calls, 2, "a visit counts");
});

test("expire with a prefix only invalidates matching keys and forces their next full fetch", async () => {
  let viewsCalls = 0;
  let otherCalls = 0;
  const newest = async () => "same";
  assert.equal(await kept("views:abc", 60, async () => ++viewsCalls, true, newest), 1);
  assert.equal(await kept("other:abc", 60, async () => ++otherCalls, true, newest), 1);
  expire("views:");
  // Matching key refetches even when `newest` reports the same version; unrelated key stays cached.
  assert.equal(await kept("views:abc", 60, async () => ++viewsCalls, true, newest), 2);
  assert.equal(await kept("other:abc", 60, async () => ++otherCalls, true, newest), 1);
});
