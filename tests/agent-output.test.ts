import assert from "node:assert/strict";
import { test } from "node:test";
import { answer, answerMany, fitted } from "../lib/agent-output.ts";
import { parse } from "../lib/diff.ts";
import { described, remarkHtmlImages } from "../lib/images.ts";

const lines = { "app/job.py": parse("@@ -1,3 +1,3 @@\n a\n-old\n+b\n c") };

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

test("a chapter keeps the images the app can show: GitHub's, and screenshots that were kept", () => {
  const pasted = "https://github.com/user-attachments/assets/68002e69-0b44";
  const committed = "https://github.com/o/r/blob/assets/plot.png?raw=true";
  const images = [
    { src: pasted, caption: "Before" },
    { src: committed },
    { src: "https://example.com/track.png", caption: "Elsewhere" },
    { src: "shots/page.png", caption: "The page" },
    { src: "shots/missing.png", caption: "Not kept" },
    { src: "shots/../../secret.png", caption: "Outside" },
  ];
  const review = fitted({ summary: "s", chapters: [{ title: "t", images } as never] }, lines, ["page.png"]);
  assert.deepEqual(review.chapters[0].images, [
    { src: pasted, caption: "Before" },
    { src: committed, caption: "" },
    { src: "shots/page.png", caption: "The page" },
  ]);
});

test("the images GitHub keeps are found in a description, once each", () => {
  const body = `![plot](https://github.com/o/r/blob/a/p.png?raw=true)
<img width="300" alt="the form" src="https://github.com/user-attachments/assets/abc-1">
![again](https://github.com/o/r/blob/a/p.png?raw=true) ![elsewhere](https://example.com/x.png)`;
  assert.deepEqual(described(body), [
    { src: "https://github.com/o/r/blob/a/p.png?raw=true", alt: "plot" },
    { src: "https://github.com/user-attachments/assets/abc-1", alt: "the form" },
  ]);
});

test("remarkHtmlImages turns raw HTML <img> tags into markdown image nodes without touching other HTML", () => {
  const tree = {
    type: "root",
    children: [
      {
        type: "tableCell",
        children: [
          {
            type: "html",
            value:
              '<img src="https://github.com/o/r/blob/sha/shot.png?raw=true&amp;v=1" alt="Clone &amp; run" width="420">',
          },
        ],
      },
      {
        type: "html",
        value: '<p align="center"><img src="https://github.com/user-attachments/assets/abc" alt="Centered" /></p>',
      },
      {
        type: "html",
        value: "<script>alert(1)</script>",
      },
      {
        type: "code",
        value: '<img src="https://github.com/o/r/blob/sha/shot.png?raw=true">',
      },
    ],
  };
  remarkHtmlImages()(tree);
  assert.deepEqual(tree.children[0].children, [
    { type: "image", url: "https://github.com/o/r/blob/sha/shot.png?raw=true&v=1", alt: "Clone & run" },
  ]);
  assert.deepEqual(tree.children[1], {
    type: "paragraph",
    children: [{ type: "image", url: "https://github.com/user-attachments/assets/abc", alt: "Centered" }],
  });
  assert.deepEqual(tree.children[2], { type: "html", value: "<script>alert(1)</script>" });
  assert.deepEqual(tree.children[3], {
    type: "code",
    value: '<img src="https://github.com/o/r/blob/sha/shot.png?raw=true">',
  });
});

test("answerMany extracts per-PR review objects keyed case-insensitively, bare or under reviews", () => {
  const direct = answerMany(
    'Looks good overall.\n```json\n{"Org/Api#10": {"summary": "API change"}, "Org/Web #20": {"summary": "UI change"}}\n```',
  );
  assert.deepEqual(direct.get("org/api#10"), { summary: "API change" });
  assert.deepEqual(direct.get("org/web#20"), { summary: "UI change" });

  const wrapped = answerMany(JSON.stringify({ reviews: { "Org/Api#10": { summary: "Wrapped" } } }));
  assert.deepEqual(wrapped.get("org/api#10"), { summary: "Wrapped" });

  assert.equal(answerMany("No JSON here.").size, 0);
});

test("the steps to test are kept, at most six, and only with something to run", () => {
  const step = (run: unknown, expect: unknown = "It works.") => ({ run, expect });
  const many = Array.from({ length: 8 }, (_, index) => step(`Run ${index}`));
  assert.deepEqual(
    fitted(
      { summary: "x", test: [step(" Run it "), step(""), step(7), step("Open the page", undefined), step("Go", 3)] as never },
      lines,
    ).test,
    [
      { run: "Run it", expect: "It works." },
      { run: "Open the page", expect: "It works." },
      { run: "Go", expect: "" },
    ],
  );
  assert.equal(fitted({ summary: "x", test: many as never }, lines).test?.length, 6);
  assert.equal(fitted({ summary: "x" }, lines).test, undefined);
  assert.equal(fitted({ summary: "x", test: [step("")] as never }, lines).test, undefined);
});
