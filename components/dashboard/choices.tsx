"use client";

import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { agents, defaultAgent, defaultModel, effortsOf, fitEffort } from "@/lib/agents";
import { AgentIcon } from "./swatch";

type Row = readonly [label: string, options: readonly string[], value: string, change: (next: string) => void];

// Agent, model and effort rows, keeping model and effort valid when a choice above changes.
function agentRows(
  current: { agent?: string; model: string; effort: string },
  change: (next: { agent: string; model: string; effort: string }) => void,
): Row[] {
  const agent = current.agent || defaultAgent;
  return [
    [
      "Agent",
      Object.keys(agents),
      agent,
      (next) => {
        const model = defaultModel(next);
        change({ agent: next, model, effort: fitEffort(next, model, current.effort) });
      },
    ],
    [
      "Model",
      Object.keys(agents[agent] ?? agents[defaultAgent]),
      current.model,
      (model) => change({ agent, model, effort: fitEffort(agent, model, current.effort) }),
    ],
    ["Effort", effortsOf(agent, current.model), current.effort, (effort) => change({ agent, model: current.model, effort })],
  ];
}

// Rows of one-of-several choices, such as the model and the effort of an agent run.
function Choices({ rows }: { rows: Row[] }) {
  return rows.map(([label, options, value, change]) => (
    <div key={label} className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      <SegmentedControl aria-label={label} value={value} onValueChange={(next) => next && change(next)}>
        <SegmentedControlIndicator />
        {options.map((option) => (
          <SegmentedControlItem key={option} value={option}>
            {label === "Agent" ? (
              <span className="flex items-center gap-1.5">
                <AgentIcon agent={option} className="size-3.5" />
                {option}
              </span>
            ) : (
              option
            )}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  ));
}

export { Choices, agentRows };
