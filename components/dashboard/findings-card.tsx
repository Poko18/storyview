import { count, type Category } from "@/lib/github";
import { DotField } from "./dot-field";
import { RangeControl } from "./range-control";
import { Swatch } from "./swatch";

function FindingsCard({ categories, months }: { categories: Category[]; months: number }) {
  const total = categories.reduce((sum, category) => sum + category.count, 0);
  const share = (category: Category) => (total ? Math.round((category.count / total) * 100) : 0);

  return (
    <section
      aria-labelledby="outcome-title"
      className="relative overflow-hidden rounded-3xl border border-border bg-surface p-8"
    >
      <header className="flex items-start justify-between">
        <div className="flex flex-col gap-1">
          <h2 id="outcome-title" className="text-2xl font-medium">
            Pull requests by outcome
          </h2>
          <p className="text-muted-foreground">Opened in the last {months} months</p>
        </div>
        <RangeControl />
      </header>

      <div className="relative z-10 mt-10 flex w-1/2 flex-col gap-3">
        <p className="text-xs font-medium tracking-widest text-subtle-foreground uppercase">Pull requests</p>
        <p className="text-8xl font-medium tracking-tight">{count(total)}</p>
        <p className="text-muted-foreground">
          {count(categories[0].count)} merged, {share(categories[0])}% of all opened
        </p>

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
            <div key={category.label} className="flex flex-col gap-2 px-6 first:pl-0">
              <dd className="text-4xl">
                {share(category)}
                <span className="ml-1 text-lg text-subtle-foreground">%</span>
              </dd>
              <dt className="flex items-center gap-2.5 text-muted-foreground">
                <Swatch className={category.swatch} />
                {category.label}
              </dt>
              <dd className="text-sm text-subtle-foreground">{count(category.count)}</dd>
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
            <span className="text-foreground">{count(category.count)}</span>
          </p>
        ))}
      </div>
    </section>
  );
}

export { FindingsCard };
