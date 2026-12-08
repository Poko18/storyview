import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { ArrowUpRightIcon } from "lucide-react";
import { categories } from "./data";
import { DotField } from "./dot-field";

const ranges = ["3M", "6M", "12M"];

function Swatch({ className, square }: { className: string; square?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`shrink-0 ${square ? "size-2.5 rounded-xs" : "size-2 rounded-full"} ${className}`}
    />
  );
}

function FindingsCard() {
  return (
    <section
      aria-labelledby="findings-title"
      className="relative overflow-hidden rounded-3xl border border-border bg-surface p-8"
    >
      <header className="flex items-start justify-between">
        <div className="flex flex-col gap-1">
          <h2 id="findings-title" className="text-2xl font-medium">
            Findings by category
          </h2>
          <p className="text-muted-foreground">8,138 findings across 24 repositories · 1,284 reviews</p>
        </div>
        <SegmentedControl aria-label="Range" defaultValue="12M">
          <SegmentedControlIndicator />
          {ranges.map((range) => (
            <SegmentedControlItem key={range} value={range}>
              {range}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </header>

      <div className="relative z-10 mt-10 flex w-1/2 flex-col gap-3">
        <p className="text-xs font-medium tracking-widest text-subtle-foreground uppercase">Findings caught</p>
        <p className="flex items-center gap-4 text-8xl font-medium tracking-tight">
          8,138
          <span className="flex items-center gap-1 rounded-full bg-raised px-2.5 py-1 text-sm tracking-normal text-positive">
            <ArrowUpRightIcon aria-hidden="true" className="size-3.5" />
            312
          </span>
        </p>
        <p className="text-muted-foreground">across 24 repositories this month</p>

        <div aria-hidden="true" className="mt-3 flex h-3 gap-1">
          {categories.map((category) => (
            <span
              key={category.label}
              style={{ "--share": category.share } as React.CSSProperties}
              className={`grow-(--share) rounded-xs ${category.swatch}`}
            />
          ))}
        </div>

        <dl className="mt-3 flex divide-x divide-border">
          {categories.map((category) => (
            <div key={category.label} className="flex flex-col gap-2 px-6 first:pl-0">
              <dd className="text-4xl">
                {category.share}
                <span className="ml-1 text-lg text-subtle-foreground">%</span>
              </dd>
              <dt className="flex items-center gap-2.5 text-muted-foreground">
                <Swatch className={category.swatch} />
                {category.label}
              </dt>
              <dd className="text-sm text-subtle-foreground">{category.count}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="absolute right-0 bottom-0 h-4/5 w-3/5">
        <DotField />
        {categories.slice(0, 2).map((category, index) => (
          <p
            key={category.label}
            className={`absolute flex items-center gap-2.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-sm text-muted-foreground ${index ? "top-1/2 right-6" : "top-1/4 left-1/4"}`}
          >
            <Swatch className={category.swatch} />
            {category.label}
            <span className="text-foreground">{category.count}</span>
          </p>
        ))}
      </div>
    </section>
  );
}

export { FindingsCard, Swatch };
