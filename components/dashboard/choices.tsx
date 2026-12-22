"use client";

import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { ChevronsUpDownIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { agentModels } from "@/app/actions";
import { agents, defaultAgent, defaultModel, effortsOf, fitEffort, modelOf, type Catalog } from "@/lib/agents";
import { AgentIcon } from "./swatch";

type Row = readonly [label: string, options: readonly string[], value: string, change: (next: string) => void];

// The models the CLIs offer, asked for each time a picker shows. Until the answer comes, the last one.
let known = agents;
function useAgents() {
  const [catalog, setCatalog] = useState(known);
  useEffect(() => void agentModels().then((next) => setCatalog((known = next))), []);
  return catalog;
}

// Agent, model and effort rows, keeping model and effort valid when a choice above changes.
function agentRows(
  catalog: Catalog,
  current: { agent?: string; model: string; effort: string },
  change: (next: { agent: string; model: string; effort: string }) => void,
): Row[] {
  const agent = current.agent || defaultAgent;
  // A model saved under an older name shows as the newest of its family.
  const model = modelOf(catalog, agent, current.model)?.[0] ?? current.model;
  return [
    [
      "Agent",
      Object.keys(catalog),
      agent,
      (next) => {
        const model = defaultModel(catalog, next);
        change({ agent: next, model, effort: fitEffort(catalog, next, model, current.effort) });
      },
    ],
    [
      "Model",
      Object.keys(catalog[agent] ?? catalog[defaultAgent]),
      model,
      (model) => change({ agent, model, effort: fitEffort(catalog, agent, model, current.effort) }),
    ],
    ["Effort", effortsOf(catalog, agent, model), current.effort, (effort) => change({ agent, model, effort })],
  ];
}

// Rows of one-of-several choices, such as the model and the effort of an agent run.
function Choices({ rows }: { rows: Row[] }) {
  return rows.map(([label, options, value, change]) => (
    <div key={label} className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      {/* A CLI can list more models than fit in a row. */}
      {options.join("").length > 40 ? (
        <Select value={value} onValueChange={(next) => next && change(next as string)} items={[...options]}>
          <SelectTrigger aria-label={label} className="h-11 w-auto">
            <SelectValue />
            <ChevronsUpDownIcon aria-hidden="true" className="size-4 text-subtle-foreground" />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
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
      )}
    </div>
  ));
}

export { Choices, agentRows, useAgents };
