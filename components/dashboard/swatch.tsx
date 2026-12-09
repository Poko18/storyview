function Swatch({ className, square }: { className: string; square?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`shrink-0 ${square ? "size-2.5 rounded-xs" : "size-2 rounded-full"} ${className}`}
    />
  );
}

export { Swatch };
