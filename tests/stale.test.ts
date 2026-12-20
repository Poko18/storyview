import assert from "node:assert/strict";
import { test } from "node:test";
import { isStale, untouched } from "../lib/stale.ts";

const day = 86_400_000;
const now = Date.parse("2026-12-16T12:00:00Z");

test("a pull request is stale after the set number of days without an update", () => {
  assert.equal(isStale(new Date(now - 30 * day).toISOString(), 30, now), false);
  assert.equal(isStale(new Date(now - 30 * day - 1).toISOString(), 30, now), true);
  assert.equal(untouched("2026-10-03T00:00:00Z", now), "untouched since Oct");
  assert.equal(untouched("2025-10-03T00:00:00Z", now), "untouched since Oct 2025");
});
