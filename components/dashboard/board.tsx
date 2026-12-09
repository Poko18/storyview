// A board of columns that scrolls sideways when they do not fit. Each column is a list of cards.
function Board({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="flex shrink-0 gap-4 overflow-x-auto pb-2">
      {children}
    </section>
  );
}

function BoardColumn({
  icon,
  label,
  count,
  note,
  empty,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  count: number;
  // What it means for a card to be in this column.
  note?: string;
  empty: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={label} className="flex min-w-72 flex-1 basis-0 flex-col gap-2 rounded-3xl bg-surface p-2">
      <h3 className="flex items-center gap-2.5 px-3 pt-2 pb-1 font-medium">
        {icon}
        {label}
        <span className="font-normal text-subtle-foreground tabular-nums">{count}</span>
      </h3>
      {note && <p className="px-3 text-sm text-subtle-foreground">{note}</p>}
      {count === 0 && <p className="px-3 pb-3 text-sm text-subtle-foreground">{empty}</p>}
      <ul className="flex max-h-160 flex-col gap-2 overflow-y-auto">{children}</ul>
    </section>
  );
}

export { Board, BoardColumn };
