"use client";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import type { ChangedFile as File } from "@/lib/github";

function ChangedFile({ file, children }: { file: File; children: React.ReactNode }) {
  return (
    <Collapsible defaultOpen id={file.path} className="scroll-mt-8">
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
