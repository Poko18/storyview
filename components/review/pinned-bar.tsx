"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

function PinnedBar({ children }: { children: ReactNode }) {
  const mark = useRef<HTMLDivElement>(null);
  const [past, setPast] = useState(false);

  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => setPast(!entry.isIntersecting));
    watcher.observe(mark.current!);
    return () => watcher.disconnect();
  }, []);

  return (
    <>
      <div ref={mark} aria-hidden="true" className="-mb-8 h-0" />
      {/* No height of its own, so the page does not move when the bar comes in. */}
      <div className="sticky -top-8 z-20 -mx-10 -mb-8 h-0">
        {past && (
          <div className="absolute inset-x-0 top-0 flex items-center gap-4 border-b border-border bg-background/90 px-10 py-3 backdrop-blur">
            {children}
          </div>
        )}
      </div>
    </>
  );
}

export { PinnedBar };
