import assert from "node:assert/strict";
import { test } from "node:test";
import { fitted } from "../lib/agent-output.ts";
import { layout } from "../lib/flow.ts";

const step = (label: string, next?: number[]) => ({ label, next });

test("steps with no links form one row", () => {
  const { places, links } = layout({ title: "", steps: [step("a"), step("b"), step("c")] });
  assert.deepEqual(
    places,
    [0, 1, 2].map((column) => ({ column, row: 0 })),
  );
  assert.deepEqual(links, [
    { from: 0, to: 1 },
    { from: 1, to: 2 },
  ]);
});

test("a split puts both branches in one column, and the join after the longer path", () => {
  const { places } = layout({
    title: "",
    steps: [step("start", [1, 2]), step("left", [4]), step("right", [3]), step("extra"), step("end")],
  });
  assert.deepEqual(
    places.map((place) => `${place.column}:${place.row}`),
    ["0:0", "1:0", "1:1", "2:0", "3:0"],
  );
});

test("the agent's step numbers become forward links only", () => {
  const review = fitted(
    {
      summary: "It adds a check.",
      flow: {
        title: "Run",
        steps: [step("a", [2, 3, 3, 1, 9, "x" as never]), step("b", [1]), step("c", [])],
      },
    },
    {},
  );
  assert.deepEqual(
    review.flow?.steps.map((item) => item.next),
    [[1, 2], [], []],
  );
});
