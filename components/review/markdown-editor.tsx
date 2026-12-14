"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import {
  type TriggerMenuDataItem,
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuList,
  TriggerMenuStatus,
} from "@ui-sdk/react/trigger-menu";
import { Toggle, ToggleIcon } from "@ui-sdk/react/toggle";
import { Toolbar, ToolbarButton, ToolbarSeparator } from "@ui-sdk/react/toolbar";
import {
  BoldIcon,
  CodeIcon,
  FileDiffIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  TextQuoteIcon,
  UnfoldVerticalIcon,
} from "lucide-react";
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

type Person = { login: string; name: string | null; avatarUrl: string };

function MarkdownEditor({
  label,
  value,
  onChange,
  original,
  rows = 4,
  autoFocus,
  mentions,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  original?: string;
  rows?: number;
  autoFocus?: boolean;
  // Who @ suggests: the people GitHub lets you mention in the pull request's repository.
  mentions?: (query: string) => Promise<Person[]>;
}) {
  const [tab, setTab] = useState("Write");
  const [fit, setFit] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const edit = (change: (selected: string) => string) => {
    const start = area.current?.selectionStart ?? value.length;
    const end = area.current?.selectionEnd ?? value.length;
    onChange(value.slice(0, start) + change(value.slice(start, end)) + value.slice(end));
    area.current?.focus();
  };

  return (
    <div data-slot="markdown-editor" data-fit={fit || undefined}>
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
            <ToolbarSeparator />
            <Toggle
              aria-label="Fit the box to the text"
              pressed={fit}
              onPressedChange={(pressed) => {
                // A height dragged by hand would hold the box at that size.
                area.current?.style.removeProperty("height");
                setFit(pressed);
              }}
            >
              <ToggleIcon>
                <UnfoldVerticalIcon />
              </ToggleIcon>
            </Toggle>
          </Toolbar>
        )}
      </div>
      {tab === "Write" ? (
        <TriggerMenu
          triggers={
            mentions
              ? [
                  {
                    char: "@",
                    pattern: /[\w-]/,
                    maxLength: 39,
                    items: (query: string) =>
                      mentions(query).then((people) =>
                        people.map((person) => ({ value: person.login, label: person.login, person })),
                      ),
                  },
                ]
              : []
          }
        >
          <TriggerMenuInput
            ref={area}
            autoFocus={autoFocus}
            rows={rows}
            aria-label={label}
            placeholder="Leave a comment. Markdown works. Type @ to mention someone."
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
          <div data-slot="visually-hidden">
            <TriggerMenuStatus />
          </div>
          <TriggerMenuContent>
            <TriggerMenuEmpty>{(state) => (state.empty && !state.loading ? "No one found" : null)}</TriggerMenuEmpty>
            <TriggerMenuList>
              {(state) =>
                (state.items as (TriggerMenuDataItem & { person: Person })[]).map(({ value, label, person }) => (
                  <TriggerMenuItem key={value} value={value} label={label}>
                    <Avatar className="size-5">
                      <AvatarImage src={person.avatarUrl} alt="" />
                      <AvatarFallback>{person.login[0].toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <span className="font-medium">{person.login}</span>
                    {person.name && <span className="truncate text-muted-foreground">{person.name}</span>}
                  </TriggerMenuItem>
                ))
              }
            </TriggerMenuList>
          </TriggerMenuContent>
        </TriggerMenu>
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
export type { Person };
