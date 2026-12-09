import { Swatch } from "./swatch";

type Series = { label: string; swatch: string };

// One stacked bar per day: how much happened, and of which kind.
function DayBars({
  title,
  series,
  days,
}: {
  title: string;
  series: Series[];
  days: { label: string; counts: number[] }[];
}) {
  const sum = (counts: number[]) => counts.reduce((total, count) => total + count, 0);
  const max = Math.max(...days.map((day) => sum(day.counts)), 1);
  return (
    <figure className="flex h-full min-h-56 flex-col gap-4">
      <figcaption className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-lg">{title}</span>
        <span className="flex flex-wrap gap-4 text-sm text-muted-foreground">
          {series.map((item) => (
            <span key={item.label} className="flex items-center gap-2">
              <Swatch square className={item.swatch} />
              {item.label}
            </span>
          ))}
        </span>
      </figcaption>
      <ol className="flex flex-1 items-end gap-2">
        {days.map((day) => (
          <li
            key={day.label}
            title={`${day.label}: ${series.map((item, index) => `${day.counts[index]} ${item.label.toLowerCase()}`).join(", ")}`}
            className="flex h-full flex-1 flex-col justify-end gap-2"
          >
            <span className="text-center text-xs text-subtle-foreground tabular-nums">{sum(day.counts) || ""}</span>
            <span
              style={{ "--share": `${(sum(day.counts) / max) * 100}%` } as React.CSSProperties}
              className="flex h-(--share) min-h-1 flex-col-reverse gap-0.5 overflow-hidden rounded-md bg-ink-800"
            >
              {day.counts.map((count, index) =>
                count ? (
                  <span
                    key={index}
                    style={{ "--share": count } as React.CSSProperties}
                    className={`grow-(--share) ${series[index].swatch}`}
                  />
                ) : null,
              )}
            </span>
            <span className="truncate text-center text-xs text-subtle-foreground">{day.label}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

export { DayBars };
