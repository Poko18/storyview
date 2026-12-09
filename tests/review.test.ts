import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { markSent, saveDraft, saveReview, savedDraft } = await import("../lib/review.ts");
type Review = import("../lib/review.ts").Review;
type Draft = import("../lib/review.ts").Draft;

let number = 0;
const fresh = () => ({ owner: "acme", repository: "api", number: ++number });
const review = (createdAt: string, parts: Partial<Review> = {}): Review => ({
  agent: "Claude Code",
  model: "m",
  effort: "low",
  createdAt,
  head: "aaaaaaa",
  verdict: "comment",
  reason: "",
  summary: "s",
  body: "agent summary",
  chapters: [],
  mechanical: [],
  comments: [{ id: "c1", path: "a.ts", line: 1, severity: "nit", body: "agent" }],
  ...parts,
});
const mine = (id: string, body = "mine"): Draft["notes"][number] => ({
  id,
  path: "a.ts",
  line: 2,
  side: "RIGHT",
  body,
  by: "you",
  kept: true,
  head: "aaaaaaa",
});
const ids = (draft: Draft | null) => draft?.notes.map((note) => note.id);

test("a review with no edits of yours starts from a clean sheet", () => {
  const pull = fresh();
  saveReview(pull, review("1"));
  assert.equal(savedDraft(pull), null);
});

test("comments you wrote while the agent worked stay next to its own", () => {
  const pull = fresh();
  saveDraft(pull, null, { verdict: "comment", body: "", notes: [mine("x")] });
  saveReview(pull, review("1"));
  assert.deepEqual(ids(savedDraft(pull)), ["c1", "x"]);
  assert.equal(savedDraft(pull)?.body, "agent summary");
});

test("a summary and a verdict you changed survive the next review, the agent's own do not", () => {
  const pull = fresh();
  saveReview(pull, review("1"));
  saveDraft(pull, "1", { verdict: "approve", body: "my summary", notes: [] });
  saveReview(pull, review("2", { body: "second summary", verdict: "request_changes" }));
  assert.deepEqual([savedDraft(pull)?.body, savedDraft(pull)?.verdict], ["my summary", "approve"]);

  const other = fresh();
  saveReview(other, review("1"));
  saveDraft(other, "1", { verdict: "comment", body: "agent summary", notes: [mine("x")] });
  saveReview(other, review("2", { body: "second summary" }));
  assert.equal(savedDraft(other)?.body, "second summary");
});

test("what already went to GitHub is not carried into the next review", () => {
  const pull = fresh();
  saveReview(pull, review("1"));
  saveDraft(pull, "1", { verdict: "approve", body: "", notes: [mine("x")] });
  markSent(pull, "https://example.com/review", { body: "", comments: [mine("x")] });
  saveReview(pull, review("2", { body: "second summary", verdict: "request_changes" }));
  assert.deepEqual([savedDraft(pull)?.body, savedDraft(pull)?.verdict], ["second summary", "request_changes"]);
});

test("a late save from a page showing the older review cannot replace the new sheet", () => {
  const pull = fresh();
  saveReview(pull, review("1"));
  saveReview(pull, review("2", { body: "second summary" }));
  const late = {
    verdict: "approve",
    body: "typed late",
    notes: [{ ...mine("c1", "old agent"), by: "agent" as const }],
  };
  saveDraft(pull, "1", late);
  assert.equal(savedDraft(pull), null);

  saveDraft(pull, "1", { ...late, notes: [...late.notes, mine("x")] }, { body: true, verdict: false });
  const draft = savedDraft(pull)!;
  assert.deepEqual(ids(draft), ["c1", "x"]);
  assert.equal(draft.notes[0].body, "agent");
  assert.deepEqual([draft.body, draft.verdict], ["typed late", "comment"]);
});

test("a sent review leaves nothing queued, also when the page never saved again", () => {
  const pull = fresh();
  saveReview(pull, review("1"));
  const agent = { path: "a.ts", line: 1, side: "RIGHT" as const, body: "agent" };
  markSent(pull, "https://example.com/review", { body: "agent summary", comments: [agent] });
  const draft = savedDraft(pull)!;
  assert.deepEqual([draft.body, draft.notes.map((note) => note.kept)], ["", [false]]);
});

test("sending from a page that showed an older review leaves the newer suggestions alone", () => {
  const pull = fresh();
  saveDraft(pull, null, { verdict: "comment", body: "", notes: [mine("x")] });
  saveReview(pull, review("1"));
  markSent(pull, "https://example.com/review", { body: "", comments: [mine("x")] });
  const draft = savedDraft(pull)!;
  assert.deepEqual(
    [draft.body, draft.notes.map((note) => [note.id, note.kept])],
    [
      "agent summary",
      [
        ["c1", true],
        ["x", false],
      ],
    ],
  );
});

test("a page that missed a send cannot queue what went out again", () => {
  const pull = fresh();
  saveReview(pull, review("1"));
  const before = savedDraft(pull);
  const sent = markSent(pull, "https://example.com/review", { body: "agent summary", comments: [] });
  const old = { verdict: "comment", body: "agent summary", notes: [mine("x")] };
  assert.equal(saveDraft(pull, "1", old, undefined, null), "stale");
  assert.equal(savedDraft(pull)?.body, "");
  assert.equal(saveDraft(pull, "1", { ...old, body: "" }, undefined, sent.at), undefined);
  assert.deepEqual(ids(savedDraft(pull)), ["x"]);
  assert.equal(before, null);
});

test("a late save does not check a comment again that was unchecked since", () => {
  const pull = fresh();
  saveDraft(pull, null, { verdict: "comment", body: "", notes: [mine("x")] });
  saveReview(pull, review("1"));
  markSent(pull, "https://example.com/review", { body: "", comments: [mine("x")] });
  saveReview(pull, review("2"));
  saveDraft(pull, "1", { verdict: "comment", body: "", notes: [mine("x"), mine("y")] });
  assert.deepEqual(
    savedDraft(pull)
      ?.notes.filter((note) => note.by === "you")
      .map((note) => [note.id, note.kept]),
    [
      ["x", false],
      ["y", true],
    ],
  );
});
