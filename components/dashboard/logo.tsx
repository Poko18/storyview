function Logo({ className }: { className?: string }) {
  return (
    <svg data-slot="logo" viewBox="0 0 48 48" aria-hidden="true" className={className}>
      <rect x="7" y="8" width="34" height="8" rx="4" className="fill-foreground" />
      <rect x="7" y="20" width="23" height="8" rx="4" className="fill-lilac" />
      <rect x="7" y="32" width="13" height="8" rx="4" className="fill-iris" />
    </svg>
  );
}

export { Logo };
