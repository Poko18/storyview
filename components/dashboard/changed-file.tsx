"use client";

import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { ChevronRightIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { ChangedFile as File } from "@/lib/github";

// `anchor` is off for a second listing of the same files on one page: a jump goes to the first. With
// `onViewed` the file has a "Viewed" tick, as on GitHub: ticked, it folds to its header, and the next file comes up.
function ChangedFile({
  file,
  anchor = true,
  viewed = false,
  onViewed,
  children,
}: {
  file: File;
  anchor?: boolean;
  viewed?: boolean;
  onViewed?: (viewed: boolean) => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(!viewed);
  // Viewed can also arrive later, from the ticks this browser kept: the file folds then too.
  const [was, setWas] = useState(viewed);
  if (was !== viewed) {
    setWas(viewed);
    setOpen(!viewed);
  }
  const header = useRef<HTMLDivElement>(null);
  return (
    <Collapsible open={open} onOpenChange={setOpen} id={anchor ? file.path : undefined} className="scroll-mt-24">
      <div ref={header} className={`flex scroll-mt-24 items-center gap-4 pr-5 ${open ? "border-b border-border" : ""}`}>
        <CollapsibleTrigger className="group min-w-0 flex-1 border-0">
          <ChevronRightIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground transition-transform group-data-open:rotate-90"
          />
          <span className={`truncate font-mono text-sm ${viewed ? "text-muted-foreground" : ""}`}>{file.path}</span>
          <span className="ml-auto flex shrink-0 items-center gap-3 text-sm tabular-nums">
            <span className="text-positive">+{file.additions}</span>
            <span className="text-coral">−{file.deletions}</span>
          </span>
        </CollapsibleTrigger>
        {onViewed && (
          <label data-slot="label" className="shrink-0 text-sm whitespace-nowrap text-muted-foreground">
            <Checkbox
              checked={viewed}
              onCheckedChange={(next) => {
                onViewed(next === true);
                setOpen(next !== true);
                if (next === true) header.current?.scrollIntoView({ block: "start", behavior: "smooth" });
              }}
            >
              <CheckboxIndicator />
            </Checkbox>
            Viewed
          </label>
        )}
      </div>
      <CollapsiblePanel>{children}</CollapsiblePanel>
    </Collapsible>
  );
}

export { ChangedFile };
