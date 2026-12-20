import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { covers, titleMatches } = await import("../lib/match.ts");
const { markers, removeMarker, saveMarker, withMarkers } = await import("../lib/markers.ts");

test("a marker matches by its kind, without case, inside its repositories", () => {
  assert.equal(titleMatches({ match: "starts", pattern: "dont merge" }, "build(ACME-1): DONT MERGE staging"), true);
  assert.equal(titleMatches({ match: "starts", pattern: "dont merge" }, "fix: merge it, dont merge"), false);
  assert.equal(titleMatches({ match: "contains", pattern: "(do not merge)" }, "test: image (Do Not Merge)"), true);
  assert.equal(titleMatches({ match: "regex", pattern: "^wip\\b" }, "WIP thing"), true);
  assert.equal(titleMatches({ match: "regex", pattern: ".*" }, "anything"), true);
  assert.equal(covers([], "acme/app"), true);
  assert.equal(covers(["Acme/*"], "acme/app"), true);
  assert.equal(covers(["acme/web"], "acme/app"), false);
});

test("a bad marker is refused", () => {
  const base = { name: "M", match: "contains", pattern: "x", label: "L" } as const;
  assert.throws(() => saveMarker({ ...base, pattern: "" }), /pattern/i);
  assert.throws(() => saveMarker({ ...base, match: "regex", pattern: "(" }), /regex/i);
  assert.throws(() => saveMarker({ ...base, label: "" }), /label/i);
  assert.throws(() => saveMarker({ ...base, match: "ends" as never }), /match/i);
  assert.throws(() => saveMarker({ ...base, repositories: ["acme"] }), /owner\/name/);
});

test("rows get the labels of their markers, and keep-out marks them kept unless hidden", () => {
  saveMarker({ name: "Staging", repositories: ["acme/*"], match: "contains", pattern: "do not merge", label: "staging image", keepOut: true });
  saveMarker({ name: "Twice", match: "starts", pattern: "dont merge", label: "staging image", keepOut: false });
  saveMarker({ name: "Elsewhere", repositories: ["else/*"], match: "contains", pattern: "z", label: "other" });
  const row = (title: string, shown?: string) => ({ id: title, repository: "acme/app", number: 1, title, shown }) as never;
  const [view] = withMarkers([
    { id: "r", label: "", total: 3, rows: [row("x (do not merge)"), row("DONT MERGE: y (do not merge)", "hidden"), row("z")] },
  ]);
  assert.deepEqual(
    view.rows.map((item) => [item.labels, item.shown]),
    [
      [["staging image"], "kept"],
      [["staging image"], "hidden"],
      [[], undefined],
    ],
  );
  removeMarker(markers()[2].id);
  assert.equal(markers().length, 2);
});
