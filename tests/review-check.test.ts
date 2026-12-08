import assert from "node:assert/strict";
import { test } from "node:test";
import { outgoing } from "../lib/review-check.ts";

const comment = { path: "app/job.py", line: 12, side: "RIGHT", body: " Why? " };

test("a review goes out in the shape GitHub takes", () => {
  assert.deepEqual(outgoing({ verdict: "request_changes", body: " Please fix. ", comments: [comment] }), {
    event: "REQUEST_CHANGES",
    body: "Please fix.",
    comments: [{ path: "app/job.py", line: 12, side: "RIGHT", body: "Why?" }],
  });
});

test("approving needs no text", () => {
  assert.equal(outgoing({ verdict: "approve", body: "", comments: [] }).event, "APPROVE");
});

test("anything but approve needs a summary or a comment", () => {
  assert.throws(() => outgoing({ verdict: "comment", body: " ", comments: [] }), /summary or keep a comment/);
});

test("an unknown verdict is refused", () => {
  assert.throws(() => outgoing({ verdict: "merge", body: "x" }), /Pick a verdict/);
  assert.throws(() => outgoing({ verdict: "constructor", body: "x" }), /Pick a verdict/);
});

test("a comment with no text, no path or no line is refused", () => {
  for (const broken of [{ body: "" }, { path: "" }, { line: 0 }, { line: 1.5 }, { line: "x" }]) {
    assert.throws(
      () => outgoing({ verdict: "comment", comments: [{ ...comment, ...broken }] }),
      /empty or has no line/,
    );
  }
  assert.throws(() => outgoing({ verdict: "comment", comments: [null] }), /empty or has no line/);
});

test("a side that is not LEFT counts as RIGHT", () => {
  assert.equal(outgoing({ verdict: "comment", comments: [{ ...comment, side: "up" }] }).comments[0].side, "RIGHT");
});
