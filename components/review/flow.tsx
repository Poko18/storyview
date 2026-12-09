"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { layout } from "@/lib/flow";
import type { Flow } from "@/lib/review";
import { Prose } from "./notes";

// ponytail: up to 8 steps deep and 4 side by side, which the agent's three to seven steps never reach.
// A step past that lands in the last one.
const rows = [
  "row-start-1",
  "row-start-2",
  "row-start-3",
  "row-start-4",
  "row-start-5",
  "row-start-6",
  "row-start-7",
  "row-start-8",
];
const columns = ["col-start-1", "col-start-2", "col-start-3", "col-start-4"];

// A flow as a small graph: steps as cards on a canvas, hand-overs as lines. It runs downward, with
// branches side by side, so it fits the width of the page and never scrolls sideways. Its look is set in
// `app/globals.css` under `[data-slot="flow"]`.
function FlowChart({ flow }: { flow: Flow }) {
  const { places, links } = useMemo(() => layout(flow), [flow]);
  const steps = useRef<HTMLOListElement>(null);
  const [lines, setLines] = useState<string[]>([]);
  const arrow = useId();

  // The cards size themselves by their text, so the lines are drawn from where the cards ended up.
  useEffect(() => {
    const list = steps.current!;
    const draw = () => {
      const base = list.getBoundingClientRect();
      const boxes = [...list.children].map((step) => step.getBoundingClientRect());
      setLines(
        links.map(({ from, to }) => {
          const [a, b] = [boxes[from], boxes[to]];
          const [x1, y1] = [a.left + a.width / 2 - base.left, a.bottom - base.top];
          const [x2, y2] = [b.left + b.width / 2 - base.left, b.top - base.top - 6];
          const middle = (y1 + y2) / 2;
          return `M${x1},${y1} C${x1},${middle} ${x2},${middle} ${x2},${y2}`;
        }),
      );
    };
    const watch = new ResizeObserver(draw);
    watch.observe(list);
    return () => watch.disconnect();
  }, [links]);

  return (
    <figure data-slot="flow">
      <figcaption>{flow.title}</figcaption>
      <div data-slot="flow-canvas">
        <div className="relative mx-auto w-fit max-w-full">
          <ol ref={steps} className="grid auto-cols-fr justify-items-center gap-x-6 gap-y-9">
            {flow.steps.map((step, index) => (
              <li
                key={index}
                data-slot="flow-step"
                data-changed={step.changed || undefined}
                className={`${rows[Math.min(places[index].column, 7)]} ${columns[Math.min(places[index].row, 3)]}`}
              >
                <p data-slot="flow-step-title">
                  <Prose text={step.label} />
                </p>
                {step.note && (
                  <p data-slot="flow-step-note">
                    <Prose text={step.note} />
                  </p>
                )}
                {step.changed && <p data-slot="flow-step-mark">Changed in this pull request</p>}
                <span className="sr-only">
                  {links.some((link) => link.from === index) &&
                    `Leads to: ${links
                      .filter((link) => link.from === index)
                      .map((link) => flow.steps[link.to].label)
                      .join(", ")}`}
                </span>
              </li>
            ))}
          </ol>
          <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full">
            <defs>
              <marker id={arrow} viewBox="0 0 8 8" refX="1" refY="4" markerWidth="8" markerHeight="8" orient="auto">
                <path d="M1,1 L7,4 L1,7" data-slot="flow-arrow" />
              </marker>
            </defs>
            {lines.map((line, index) => (
              <path key={index} d={line} data-slot="flow-line" markerEnd={`url(#${arrow})`} />
            ))}
          </svg>
        </div>
      </div>
    </figure>
  );
}

export { FlowChart };
