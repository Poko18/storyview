"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { layout } from "@/lib/flow";
import type { Flow } from "@/lib/review";
import { Prose } from "./notes";

// ponytail: up to 8 columns and 6 rows, which the agent's three to seven steps never reach. A step past
// that lands in the last one.
const columns = [
  "col-start-1",
  "col-start-2",
  "col-start-3",
  "col-start-4",
  "col-start-5",
  "col-start-6",
  "col-start-7",
  "col-start-8",
];
const rows = ["row-start-1", "row-start-2", "row-start-3", "row-start-4", "row-start-5", "row-start-6"];

// A flow as a small graph: steps as cards on a canvas, hand-overs as lines. Its look is set in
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
          const [x1, y1] = [a.right - base.left, a.top + a.height / 2 - base.top];
          const [x2, y2] = [b.left - base.left - 6, b.top + b.height / 2 - base.top];
          const middle = (x1 + x2) / 2;
          return `M${x1},${y1} C${middle},${y1} ${middle},${y2} ${x2},${y2}`;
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
        <div className="relative w-max">
          <ol ref={steps} className="grid auto-cols-max gap-x-14 gap-y-4">
            {flow.steps.map((step, index) => (
              <li
                key={index}
                data-slot="flow-step"
                data-changed={step.changed || undefined}
                className={`${columns[Math.min(places[index].column, 7)]} ${rows[Math.min(places[index].row, 5)]}`}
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
