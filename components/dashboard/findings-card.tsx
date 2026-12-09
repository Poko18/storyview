import type { Category } from "@/lib/github";
import { Swatch } from "./swatch";

// Not the one of lib/github: this card is also drawn in the browser, where that module cannot go.
const count = (value: number) => value.toLocaleString("en-US");

// A total split into its parts on the left, and a chart of the same thing on the right.
function FindingsCard({
  title,
  note,
  categories,
  children,
}: {
  title: string;
  note: React.ReactNode;
  categories: Category[];
  children: React.ReactNode;
}) {
  const total = categories.reduce((sum, category) => sum + category.count, 0);
  const share = (category: Category) => (total ? Math.round((category.count / total) * 100) : 0);

  return (
    <section aria-labelledby="outcome-title" className="@container rounded-3xl border border-border bg-surface p-8">
      {/* Side by side when the card is wide enough for readable squares, stacked otherwise. */}
      <div className="flex flex-col gap-8 @6xl:flex-row">
        <div className="flex w-1/2 flex-col gap-3 @6xl:w-min @6xl:shrink-0">
          <h2 id="outcome-title" className="text-xs font-medium tracking-widest text-subtle-foreground uppercase">
            {title}
          </h2>
          <p className="text-8xl font-medium tracking-tight">{count(total)}</p>
          <p className="text-muted-foreground">{note}</p>

          <div aria-hidden="true" className="mt-3 flex h-3 gap-1">
            {categories.map((category) => (
              <span
                key={category.label}
                style={{ "--share": category.count } as React.CSSProperties}
                className={`grow-(--share) rounded-xs ${category.swatch}`}
              />
            ))}
          </div>

          <dl className="mt-3 flex divide-x divide-border">
            {categories.map((category) => (
              <div key={category.label} className="flex flex-col gap-2 px-4 first:pl-0">
                <dd className="flex items-baseline gap-1 text-4xl">
                  {share(category)}
                  <span className="text-lg text-subtle-foreground">%</span>
                  <span className="ml-2 text-sm text-subtle-foreground tabular-nums">{count(category.count)}</span>
                </dd>
                <dt className="flex items-center gap-2.5 whitespace-nowrap text-muted-foreground">
                  <Swatch className={category.swatch} />
                  {category.label}
                </dt>
              </div>
            ))}
          </dl>
        </div>

        <div className="border-t border-border pt-8 @6xl:min-w-0 @6xl:flex-1 @6xl:border-t-0 @6xl:border-l @6xl:pt-0 @6xl:pl-8">
          {children}
        </div>
      </div>
    </section>
  );
}

export { FindingsCard };
