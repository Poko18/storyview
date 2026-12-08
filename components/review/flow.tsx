import { ArrowRightIcon } from "lucide-react";
import type { Flow } from "@/lib/review";
import { Prose } from "./notes";

// ponytail: a straight line of steps. Draw a real graph (branches, joins) when reviews need one.
function FlowChart({ flow }: { flow: Flow }) {
  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="text-sm text-muted-foreground">{flow.title}</figcaption>
      <ol className="flex flex-wrap items-stretch gap-y-3">
        {flow.steps.map((step, index) => (
          <li key={index} className="flex items-center">
            <div
              className={`flex h-full max-w-56 flex-col gap-1 rounded-xl border px-4 py-3 ${step.changed ? "border-iris bg-iris/10" : "border-border bg-background"}`}
            >
              <span className="font-medium">
                <Prose text={step.label} />
              </span>
              {step.note && (
                <span className="text-sm text-muted-foreground">
                  <Prose text={step.note} />
                </span>
              )}
              {step.changed && <span className="text-xs tracking-widest text-lilac uppercase">Changed here</span>}
            </div>
            {index < flow.steps.length - 1 && (
              <ArrowRightIcon aria-hidden="true" className="mx-2 size-4 shrink-0 text-subtle-foreground" />
            )}
          </li>
        ))}
      </ol>
    </figure>
  );
}

export { FlowChart };
