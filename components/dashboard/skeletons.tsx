function Bone({ className }: { className: string }) {
  return <span aria-hidden="true" className={`block animate-pulse rounded-lg bg-raised ${className}`} />;
}

const card = "rounded-3xl border border-border bg-surface";

function NumbersSkeleton() {
  return (
    <div role="status" aria-label="Loading numbers" className="flex flex-col gap-6">
      <div className={`grid grid-cols-4 divide-x divide-border ${card}`}>
        {["Needs your review", "Opened", "Merged", "Awaiting review"].map((label) => (
          <div key={label} className="flex flex-col gap-3 p-6">
            <span className="text-muted-foreground">{label}</span>
            <Bone className="h-9 w-24" />
            <Bone className="h-5 w-44" />
          </div>
        ))}
      </div>
      <div className={`flex flex-col gap-3 p-8 ${card}`}>
        <h2 className="text-xs font-medium tracking-widest text-subtle-foreground uppercase">
          Pull requests by outcome
        </h2>
        <Bone className="h-24 w-80" />
        <Bone className="h-5 w-96" />
        <Bone className="mt-3 h-3 w-1/2" />
        <Bone className="mt-3 h-24 w-1/2" />
      </div>
    </div>
  );
}

function TableSkeleton() {
  return (
    <div role="status" aria-label="Loading pull requests" className={`overflow-hidden ${card}`}>
      <div className="flex gap-8 border-b border-border px-8 py-5">
        <Bone className="h-6 w-40" />
        <Bone className="h-6 w-40" />
        <Bone className="h-6 w-28" />
      </div>
      <div className="flex gap-3 px-8 py-6">
        <Bone className="h-11 w-96" />
        <Bone className="h-11 w-24" />
        <Bone className="h-11 w-32" />
      </div>
      <div className="divide-y divide-border border-t border-border">
        {Array.from({ length: 6 }, (_, row) => (
          <div key={row} className="flex h-16 items-center gap-6 px-8">
            <Bone className="size-5" />
            <Bone className="size-7 rounded-full" />
            <Bone className="h-5 w-28" />
            <Bone className="h-5 flex-1" />
            <Bone className="h-5 w-32" />
            <Bone className="h-5 w-20" />
            <Bone className="h-5 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

export { Bone, NumbersSkeleton, TableSkeleton };
