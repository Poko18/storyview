"use client";

import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";

// Rows of one-of-several choices, such as the model and the effort of an agent run.
function Choices({
  rows,
}: {
  rows: (readonly [label: string, options: readonly string[], value: string, change: (next: string) => void])[];
}) {
  return rows.map(([label, options, value, change]) => (
    <div key={label} className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      <SegmentedControl aria-label={label} value={value} onValueChange={(next) => next && change(next)}>
        <SegmentedControlIndicator />
        {options.map((option) => (
          <SegmentedControlItem key={option} value={option}>
            {option}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  ));
}

export { Choices };
