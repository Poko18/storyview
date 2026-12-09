import assert from "node:assert/strict";
import { test } from "node:test";
import { answer, fitted, told } from "../lib/agent-output.ts";
import { parse } from "../lib/diff.ts";

const lines = { "app/job.py": parse("@@ -1,3 +1,3 @@\n a\n-old\n+b\n c") };

test("a tool call becomes one log line without the worktree path", () => {
  const steps = told(
    {
      type: "assistant",
      message: {
        content: [
          { type: "text", text: " Reading the validator. " },
          { type: "tool_use", name: "Read", input: { file_path: "/work/tree/app/job.py" } },
          { type: "thinking", text: "hidden" },
        ],
      },
    },
    "/work/tree",
  );
  assert.deepEqual(steps, [
    { kind: "say", text: "Reading the validator." },
    { kind: "tool", text: "Read app/job.py" },
  ]);
});

test("events that are not the agent speaking give no log lines", () => {
  assert.deepEqual(told({ type: "user" }, null), []);
  assert.deepEqual(
    told({ type: "assistant", message: { content: [{ type: "text", text: '{"verdict":1}' }] } }, null),
    [],
  );
});

test("what a tool printed is shown, cut to its first lines", () => {
  const long = Array.from({ length: 20 }, (_, index) => `/work/tree/file${index}.py`).join("\n");
  const [step] = told(
    { type: "user", message: { content: [{ type: "tool_result", content: [{ type: "text", text: long }] }] } },
    "/work/tree",
  );
  assert.equal(step.kind, "out");
  assert.equal(step.text.split("\n").length, 13);
  assert.ok(step.text.startsWith("file0.py") && step.text.endsWith("… 8 more lines"));
});

test("the review is found bare, fenced, and inside a sentence", () => {
  const review = { summary: "It adds a check." };
  assert.deepEqual(answer(JSON.stringify(review)), review);
  assert.deepEqual(answer("Here it is:\n```json\n" + JSON.stringify(review) + "\n```\nDone."), review);
  assert.deepEqual(answer("Result: " + JSON.stringify(review)), review);
});

test("an answer with no review is refused", () => {
  assert.throws(() => answer("I could not finish."), /did not return a review/);
  assert.throws(() => answer("[1, 2]"), /did not return a review/);
});

test("a review with missing lists still renders", () => {
  const review = fitted({ summary: "It adds a check.", chapters: [{ title: "One" } as never] }, lines);
  assert.equal(review.verdict, "comment");
  assert.deepEqual(review.comments, []);
  assert.deepEqual(review.chapters[0].check, []);
  assert.deepEqual(review.chapters[0].blocks, []);
  assert.equal(review.chapters[0].id, "chapter-1");
});

test("a review with no summary is refused", () => {
  assert.throws(() => fitted({ chapters: [] }, lines), /no summary/);
});

test("comments and blocks outside the diff are dropped", () => {
  const comment = { id: "a", path: "app/job.py", severity: "nit" as const, body: "Why?" };
  const review = fitted(
    {
      summary: "It adds a check.",
      comments: [
        { ...comment, line: 2 },
        { ...comment, id: "b", line: 40 },
        { ...comment, id: "c", line: 2, path: "other.py" },
        { ...comment, id: "d", line: 2, body: " " },
        { ...comment, id: "e", line: 1, side: "LEFT" as const },
      ],
      mechanical: [
        { path: "app/job.py", note: "typing" },
        { path: "gone.py", note: "?" },
      ],
    },
    lines,
  );
  assert.deepEqual(
    review.comments.map((kept) => kept.line),
    [2],
  );
  assert.equal(review.mechanical.length, 1);
});

test("values the page has no drawing for are replaced", () => {
  const review = fitted(
    {
      summary: "It adds a check.",
      flow: { title: "Run", steps: [{ label: "a" }, { label: 5 as never }, { label: "b" }] },
      chapters: [
        {
          title: "One",
          check: [7 as never],
          risk: "extreme" as never,
          flow: { title: "x", steps: [{ label: "only" }] },
        } as never,
      ],
      comments: [
        { id: "a", path: "app/job.py", line: 2, severity: "critical" as never, side: null as never, body: "Why?" },
        { id: "b", path: "app/job.py", line: 1, severity: "nit", side: "LEFT", body: "Unchanged line, old side." },
      ],
    },
    lines,
  );
  assert.equal(review.flow?.steps.length, 2);
  assert.deepEqual(review.chapters[0].check, ["7"]);
  assert.equal(review.chapters[0].risk, "low");
  assert.equal(review.chapters[0].flow, undefined);
  assert.deepEqual(review.comments, [
    { id: "c1", path: "app/job.py", line: 2, severity: "minor", side: "RIGHT", body: "Why?" },
  ]);
});

test("a path that is only an inherited object key is not a changed file", () => {
  const review = fitted(
    {
      summary: "It adds a check.",
      chapters: [{ title: "One", blocks: [{ path: "constructor", start: 1, end: 2, note: "x" }] } as never],
      mechanical: [{ path: "toString", note: "x" }],
      comments: [{ id: "a", path: "__proto__", line: 1, severity: "nit", body: "x" }],
    },
    lines,
  );
  assert.deepEqual([review.chapters[0].blocks, review.mechanical, review.comments], [[], [], []]);
});

test("entries that are not objects are skipped, and ids never repeat", () => {
  const comment = { id: "same", path: "app/job.py", line: 2, severity: "nit" as const, body: "Why?" };
  const review = fitted(
    {
      summary: "It adds a check.",
      chapters: [null as never, { id: "x", title: "One" } as never, { id: "x", title: "Two" } as never],
      comments: [null as never, comment, { ...comment, line: 3 }],
    },
    lines,
  );
  assert.deepEqual(
    review.chapters.map((chapter) => chapter.id),
    ["chapter-1", "chapter-2"],
  );
  assert.deepEqual(
    review.comments.map((kept) => kept.id),
    ["c1", "c2"],
  );
});

test("a code block is kept only where the diff has lines to show", () => {
  const block = { path: "app/job.py", note: "x" };
  const review = fitted(
    {
      summary: "It adds a check.",
      chapters: [
        {
          title: "One",
          blocks: [
            { ...block, start: "1" as never, end: 2 },
            { ...block, start: 210, end: 240 },
            { ...block, start: {} as never, end: 2 },
          ],
        } as never,
      ],
    },
    lines,
  );
  assert.deepEqual(review.chapters[0].blocks, [{ path: "app/job.py", start: 1, end: 2, side: "RIGHT", note: "x" }]);
});

test("a code fence inside the review's own text is not taken for the wrapper", () => {
  const review = { summary: "x", body: "Use ```{ retries: 3 }``` here" };
  assert.deepEqual(answer(JSON.stringify(review)), review);
  assert.deepEqual(answer("Here:\n" + JSON.stringify(review)), review);
});
