const WIDTH = 560;
const HEIGHT = 380;
const GLOBE = { x: 400, y: 430, radius: 390 };

const clusters = [
  { x: 170, y: 280, spread: 120, count: 170, size: 10, fill: "fill-iris" },
  { x: 510, y: 300, spread: 80, count: 70, size: 9, fill: "fill-mint" },
  { x: GLOBE.x, y: GLOBE.y, spread: GLOBE.radius, count: 420, size: 4, fill: "fill-ink-300" },
];

// Seeded so the server and the browser draw the same dots.
function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function scatter() {
  const next = random(7);
  return clusters
    .flatMap((cluster) =>
      Array.from({ length: cluster.count }, () => {
        const angle = next() * Math.PI * 2;
        const distance = cluster.spread * Math.sqrt(next()) * (0.4 + next() * 0.6);
        return {
          x: cluster.x + Math.cos(angle) * distance,
          y: cluster.y + Math.sin(angle) * distance,
          r: 1 + next() ** 3 * cluster.size,
          opacity: 0.45 + next() * 0.55,
          fill: cluster.fill,
        };
      }),
    )
    .filter((dot) => Math.hypot(dot.x - GLOBE.x, dot.y - GLOBE.y) < GLOBE.radius);
}

function DotField() {
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="size-full mask-b-from-80%">
      <circle cx={GLOBE.x} cy={GLOBE.y} r={GLOBE.radius} className="fill-ink-800" />
      {scatter().map((dot) => (
        <circle
          key={`${dot.x}-${dot.y}`}
          cx={dot.x.toFixed(1)}
          cy={dot.y.toFixed(1)}
          r={dot.r.toFixed(1)}
          opacity={dot.opacity.toFixed(2)}
          className={dot.fill}
        />
      ))}
    </svg>
  );
}

export { DotField };
