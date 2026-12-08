"use client";

import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Textarea } from "@ui-sdk/react/textarea";
import { Toolbar, ToolbarButton, ToolbarSeparator } from "@ui-sdk/react/toolbar";
import { BoldIcon, CodeIcon, FileDiffIcon, ItalicIcon, LinkIcon, ListIcon, TextQuoteIcon } from "lucide-react";
import { useRef, useState } from "react";
import { Markdown } from "./markdown";

const lines = (prefix: string) => (text: string) =>
  (text || "text")
    .split("\n")
    .map((line) => prefix + line)
    .join("\n");
const tools = [
  { label: "Bold", icon: BoldIcon, change: (text: string) => `**${text || "text"}**` },
  { label: "Italic", icon: ItalicIcon, change: (text: string) => `_${text || "text"}_` },
  { label: "Code", icon: CodeIcon, change: (text: string) => `\`${text || "code"}\`` },
  { label: "Link", icon: LinkIcon, change: (text: string) => `[${text || "text"}](url)` },
  { label: "Quote", icon: TextQuoteIcon, change: lines("> ") },
  { label: "List", icon: ListIcon, change: lines("- ") },
];

function MarkdownEditor({
  label,
  value,
  onChange,
  original,
  rows = 4,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  original?: string;
  rows?: number;
  autoFocus?: boolean;
}) {
  const [tab, setTab] = useState("Write");
  const area = useRef<HTMLTextAreaElement>(null);
  const edit = (change: (selected: string) => string) => {
    const start = area.current?.selectionStart ?? value.length;
    const end = area.current?.selectionEnd ?? value.length;
    onChange(value.slice(0, start) + change(value.slice(start, end)) + value.slice(end));
    area.current?.focus();
  };

  return (
    <div data-slot="markdown-editor">
      <div className="flex items-center justify-between gap-2 border-b border-border p-1.5">
        <SegmentedControl
          aria-label={`${label}: write or preview`}
          value={tab}
          onValueChange={(next) => setTab(next ?? tab)}
        >
          <SegmentedControlIndicator />
          {["Write", "Preview"].map((item) => (
            <SegmentedControlItem key={item} value={item}>
              {item}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        {tab === "Write" && (
          <Toolbar aria-label="Formatting">
            {tools.map((tool) => (
              <ToolbarButton key={tool.label} aria-label={tool.label} onClick={() => edit(tool.change)}>
                <tool.icon aria-hidden="true" />
              </ToolbarButton>
            ))}
            {original !== undefined && (
              <>
                <ToolbarSeparator />
                <ToolbarButton
                  aria-label="Suggest a change to this line"
                  onClick={() => edit((selected) => `${selected}\n\`\`\`suggestion\n${original}\n\`\`\`\n`)}
                >
                  <FileDiffIcon aria-hidden="true" />
                </ToolbarButton>
              </>
            )}
          </Toolbar>
        )}
      </div>
      {tab === "Write" ? (
        <Textarea
          ref={area}
          autoFocus={autoFocus}
          rows={rows}
          aria-label={label}
          placeholder="Leave a comment. Markdown works."
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <div className="min-h-24 p-4">
          {value.trim() ? (
            <Markdown text={value} original={original} />
          ) : (
            <p className="text-muted-foreground">Nothing to preview.</p>
          )}
        </div>
      )}
    </div>
  );
}

export { MarkdownEditor };
