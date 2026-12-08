"use client";

import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { ranges } from "./data";
import { useParam } from "./use-param";

function RangeControl() {
  const [range, setRange] = useParam("range", "12");

  return (
    <SegmentedControl aria-label="Range" value={range} onValueChange={setRange}>
      <SegmentedControlIndicator />
      {ranges.map((months) => (
        <SegmentedControlItem key={months} value={months}>
          {months}M
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}

export { RangeControl };
