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
  assert.equal(await kept("a", 60, load), 2);
});
