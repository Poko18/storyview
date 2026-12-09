"use client";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import type { ChangedFile as File } from "@/lib/github";

// `anchor` is off for a second listing of the same files on one page: a jump goes to the first.
function ChangedFile({ file, anchor = true, children }: { file: File; anchor?: boolean; children: React.ReactNode }) {
  return (
    <Collapsible defaultOpen id={anchor ? file.path : undefined} className="scroll-mt-8">
      <CollapsibleTrigger>
        <span className="truncate font-mono text-sm">{file.path}</span>
        <span className="ml-auto flex shrink-0 items-center gap-3 text-sm tabular-nums">
          <span className="text-positive">+{file.additions}</span>
          <span className="text-coral">−{file.deletions}</span>
        </span>
      </CollapsibleTrigger>
      <CollapsiblePanel>{children}</CollapsiblePanel>
    </Collapsible>
  );
}

export { ChangedFile };
