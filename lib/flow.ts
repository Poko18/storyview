import type { Flow } from "./review.ts";

// Where each step of a flow is drawn. Its column is how many hand-overs it takes to reach it, its row is
// its place among the steps of that column. A step with no `next` hands over to the step after it.
function layout(flow: Flow) {
  const links = flow.steps.flatMap((step, from) =>
    (step.next ?? (from + 1 < flow.steps.length ? [from + 1] : [])).map((to) => ({ from, to })),
  );
  // A link only points forward, so by the time a step hands over, its own column is settled.
  const column = flow.steps.map(() => 0);
  for (const { from, to } of links) column[to] = Math.max(column[to], column[from] + 1);
  const used: number[] = [];
  const places = column.map((at) => ({ column: at, row: (used[at] = (used[at] ?? -1) + 1) }));
  return { places, links };
}

export { layout };
