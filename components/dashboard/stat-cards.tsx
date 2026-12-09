import type { Stat } from "@/lib/github";

const WIDTH = 240;
const HEIGHT = 48;

function areaPath(trend: number[]) {
  const max = Math.max(...trend, 1);
  const step = WIDTH / (trend.length - 1);
  const line = trend.map((point, index) => `${index * step},${HEIGHT - (point / max) * HEIGHT}`);
  return `M0,${HEIGHT} L${line.join(" L")} L${WIDTH},${HEIGHT} Z`;
}

function StatCards({ stats }: { stats: Stat[] }) {
  return (
    <dl className="grid grid-cols-4 divide-x divide-border overflow-hidden rounded-3xl border border-border bg-surface">
      {stats.map((stat) => (
        <div key={stat.label} className="relative flex flex-col gap-3 p-6">
          {stat.trend && (
            <svg
              aria-hidden="true"
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              preserveAspectRatio="none"
              className="absolute inset-x-0 bottom-0 h-24 w-full fill-ink-750"
            >
              <path d={areaPath(stat.trend)} />
            </svg>
          )}
          <dt className="relative flex justify-between text-muted-foreground">
            {stat.label}
            <span className={`font-medium ${stat.delta?.startsWith("+") ? "text-positive" : ""}`}>{stat.delta}</span>
          </dt>
          <dd className="relative text-3xl font-medium">{stat.value}</dd>
          <dd className="relative text-sm text-subtle-foreground">{stat.note}</dd>
        </div>
      ))}
    </dl>
  );
}

export { StatCards };
