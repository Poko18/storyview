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
  said: {},
  ...change,
});
const by = (time: string, state = "COMMENTED") => ({ [state]: time });

test("each review submitted since, and a merge that opens up, are news", () => {
  assert.equal(news(undefined, pull({ verdict: "approved", said: { ana: by("10:00", "APPROVED") } })), "");
  assert.equal(news(pull(), pull()), "");
  assert.equal(
    news(pull(), pull({ verdict: "changes", unresolved: 2, said: { ana: by("10:00", "CHANGES_REQUESTED") } })),
    "ana requested changes",
  );
  const asked = { said: { ana: by("10:00", "CHANGES_REQUESTED") } };
  assert.equal(
    news(
      pull({ ...asked, verdict: "changes" }),
      pull({ verdict: "approved", said: { ana: by("11:00", "APPROVED"), bo: by("11:00") } }),
    ),
    "ana approved, bo commented, ready to merge",
  );
  // A second comment or approval by the same reviewer is news; a thread of your own, or a verdict GitHub lists
  // again once a review request is dropped, is not.
  const first = { said: { ana: by("10:00") } };
  assert.equal(news(pull(first), pull({ said: { ana: by("11:00") } })), "ana commented");
  assert.equal(news(pull(first), pull({ ...first, unresolved: 1 })), "");
  const approvedBy = { said: { ana: by("10:00", "APPROVED") } };
  assert.equal(news(pull(approvedBy), pull({ said: { ana: by("11:00", "APPROVED") } })), "ana approved");
  // An approval with a comment after it in the same minute is told as the approval; one comment alone as a comment.
  const both = { said: { ana: { APPROVED: "10:00", COMMENTED: "10:01" } } };
  assert.equal(news(pull(), pull(both)), "ana approved");
  assert.equal(news(pull(approvedBy), pull(both)), "ana commented");
  assert.equal(news(pull({ ...approvedBy }), pull({ ...approvedBy, verdict: "approved" })), "Ready to merge");
  // A look saved before review times were kept tells no reviews.
  assert.equal(news(pull({ said: undefined }), pull(first)), "");
  assert.equal(news(pull({ verdict: "approved", checks: "pending" }), pull({ verdict: "approved" })), "Ready to merge");
  assert.equal(news(pull(), pull({ checks: "failing", conflict: true })), "Checks failing, merge conflict");
  // Not yet known to merge, or no checks (as right after a push): not ready.
  assert.equal(news(pull(), pull({ verdict: "approved", settled: false })), "");
  const approved = { verdict: "approved" };
  assert.equal(news(pull({ ...approved, checks: "pending" }), pull({ ...approved, checks: "none" })), "");
  assert.deepEqual(
    parts(pull(), pull({ verdict: "approved", said: { ana: by("10:00", "APPROVED") } })).map((part) => part.event),
    ["approved", "ready"],
  );
});

test("the last look is kept", () => {
  assert.equal(lastSeen(), null);
  saveSeen([pull()]);
  assert.deepEqual(lastSeen(), [pull()]);
});
