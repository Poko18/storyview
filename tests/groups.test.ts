import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { cleanGroupPattern, groupKey, groupRegex, groupRows, withGroups } = await import("../lib/groups.ts");
const { groupPattern, setGroupPattern } = await import("../lib/db.ts");

test("a group pattern is trimmed, may be empty, and must compile in 200 characters", () => {
  assert.equal(cleanGroupPattern("  ACME-\\d+ "), "ACME-\\d+");
  assert.equal(cleanGroupPattern(""), "");
  assert.throws(() => cleanGroupPattern("("), /does not compile/);
  assert.throws(() => cleanGroupPattern("a".repeat(201)), /200 characters/);
});

test("the key is the first match in the title, else in the branch, and never empty", () => {
  assert.equal(groupKey("ACME-\\d+", "fix(ACME-12): x", "feat/ACME-99"), "ACME-12");
  assert.equal(groupKey("ACME-\\d+", "fix: x", "feat/ACME-99"), "ACME-99");
  assert.equal(groupKey("ACME-\\d+", "fix: x"), undefined);
  assert.equal(groupKey("x*", "abc"), undefined);
  assert.equal(groupKey("x*", "axb"), "x");
  assert.equal(groupKey("", "ACME-1"), undefined);
  assert.equal(groupKey("(", "x"), undefined);
});

const row = (id: string, group?: string) => ({ id, title: id, group }) as never;

test("groups come in the order of their first row, and rows without a key come last", () => {
  const groups = groupRows([row("1", "B"), row("2", "A"), row("3"), row("4", "B")]);
  assert.deepEqual(
    groups.map((group: { key?: string; rows: { id: string }[] }) => [group.key, group.rows.map((item) => item.id)]),
    [
      ["B", ["1", "4"]],
      ["A", ["2"]],
      [undefined, ["3"]],
    ],
  );
  assert.deepEqual(groupRows([]), []);
});

test("rows get the key of the pattern, and an empty pattern leaves the views as they are", () => {
  const views = [
    {
      id: "r",
      label: "",
      total: 2,
      rows: [{ id: "a", title: "fix(ACME-1): a" }, { id: "b", title: "b", branch: "ACME-2-b" }, { id: "c", title: "c" }],
    },
  ] as never[];
  const [view] = withGroups(views, "ACME-\\d+");
  assert.deepEqual(
    view.rows.map((item: { group?: string }) => item.group),
    ["ACME-1", "ACME-2", undefined],
  );
  assert.equal(withGroups(views, ""), views);
});

test("the group pattern is stored, and empty by default", () => {
  assert.equal(groupPattern(), "");
  setGroupPattern("ACME-\\d+");
  assert.equal(groupPattern(), "ACME-\\d+");
});

test("only a pattern that compiles groups the table", () => {
  assert.equal(groupRegex(""), undefined);
  assert.equal(groupRegex("("), undefined);
  assert.ok(groupRegex("ACME-\\d+") instanceof RegExp);
  const views = [{ id: "r", label: "", total: 1, rows: [{ id: "a", title: "(" }] }] as never[];
  assert.equal(withGroups(views, "("), views);
});
