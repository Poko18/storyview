import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { lastSeen, news: parts, saveSeen, sentence } = await import("../lib/mine.ts");
const news = (before: Parameters<typeof parts>[0], now: Parameters<typeof parts>[1]) => sentence(parts(before, now));

const pull = (change: object = {}) => ({
  pull: "acme/api#1",
  title: "Fix it",
  verdict: "required",
  checks: "passing",
  unresolved: 0,
  conflict: false,
  settled: true,
  reviewers: {},
  ...change,
});

test("a review, a change of mind and a merge that opens up are news", () => {
  assert.equal(news(undefined, pull({ verdict: "approved", reviewers: { ana: "APPROVED" } })), "");
  assert.equal(news(pull(), pull()), "");
  assert.equal(
    news(pull(), pull({ verdict: "changes", unresolved: 2, reviewers: { ana: "CHANGES_REQUESTED" } })),
    "ana requested changes",
  );
  assert.equal(
    news(
      pull({ verdict: "changes", reviewers: { ana: "CHANGES_REQUESTED" } }),
      pull({ verdict: "approved", reviewers: { ana: "APPROVED", bo: "COMMENTED" } }),
    ),
    "ana approved, bo commented, ready to merge",
  );
  // A second comment by the same reviewer is news, also beside another's verdict; a thread of your own is not.
  const first = { said: { ana: "2026-12-01T10:00:00Z" }, reviewers: { ana: "COMMENTED" } };
  assert.equal(news(pull(first), pull({ ...first, said: { ana: "2026-12-01T11:00:00Z" } })), "ana commented");
  assert.equal(news(pull(first), pull({ ...first, unresolved: 1 })), "");
  assert.equal(
    news(
      pull({ said: { ana: "10:00", bo: "10:00" }, reviewers: { ana: "COMMENTED", bo: "COMMENTED" } }),
      pull({ said: { ana: "11:00", bo: "11:00" }, reviewers: { ana: "APPROVED", bo: "COMMENTED" } }),
    ),
    "ana approved, bo commented",
  );
  // A look saved before review times were kept tells no comments.
  assert.equal(news(pull({ reviewers: { ana: "COMMENTED" } }), pull(first)), "");
  assert.equal(
    news(pull({ verdict: "approved", checks: "pending" }), pull({ verdict: "approved" })),
    "Ready to merge",
  );
  assert.equal(news(pull({ reviewers: { ana: "COMMENTED" } }), pull({ reviewers: { ana: "COMMENTED" } })), "");
  assert.equal(news(pull(), pull({ checks: "failing", conflict: true })), "Checks failing, merge conflict");
  // Not yet known to merge, or no checks (as right after a push): not ready.
  assert.equal(news(pull(), pull({ verdict: "approved", settled: false })), "");
  const approved = { verdict: "approved" };
  assert.equal(news(pull({ ...approved, checks: "pending" }), pull({ ...approved, checks: "none" })), "");
  assert.deepEqual(
    parts(pull(), pull({ verdict: "approved", reviewers: { ana: "APPROVED" } })).map((part) => part.event),
    ["approved", "ready"],
  );
});

test("the last look is kept", () => {
  assert.equal(lastSeen(), null);
  saveSeen([pull()]);
  assert.deepEqual(lastSeen(), [pull()]);
});
