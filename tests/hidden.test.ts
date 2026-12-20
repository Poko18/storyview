import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { hide, unhide, stillHidden, withHidden } = await import("../lib/hidden.ts");
const { record, waiting } = await import("../lib/requests.ts");

test("a hidden pull stays hidden until its head moves, or you show it again", () => {
  hide("Acme/App#1", "aaa");
  assert.equal(stillHidden("acme/app#1", "aaa"), true);
  assert.equal(stillHidden("acme/app#1", undefined), true);
  assert.equal(stillHidden("acme/app#1", "bbb"), false);
  // A read of another head can be an old one from the cache, so the entry stays: the head it was hidden at hides it again.
  assert.equal(stillHidden("acme/app#1", "aaa"), true);
  hide("acme/app#2", "ccc");
  unhide("ACME/app#2");
  assert.equal(stillHidden("acme/app#2", "ccc"), false);
  assert.equal(stillHidden("acme/app#3", "x"), false);
});

test("hiding a request also clears it from the bell", () => {
  record([]);
  record([{ pull: "acme/app#9", title: "Fix", author: "ana", url: "https://example.test", at: "t" }]);
  assert.equal(waiting().length, 1);
  hide("acme/app#9", "sha");
  assert.deepEqual(waiting(), []);
});

test("rows whose head is still the hidden one are marked hidden", () => {
  hide("acme/app#5", "s1");
  const row = (number: number, sha: string) => ({ id: String(number), repository: "acme/app", number, sha }) as never;
  const [view] = withHidden([{ id: "review", label: "", total: 2, rows: [row(5, "s1"), row(6, "s2")] }]);
  assert.deepEqual(
    view.rows.map((item) => item.shown),
    ["hidden", undefined],
  );
});
