"use client";

import { Button } from "@ui-sdk/react/button";
import { BotIcon, ChevronsDownIcon, ChevronsUpIcon, PlusIcon, UserIcon } from "lucide-react";
import { createContext, use, useRef, useState } from "react";
import { tints } from "@/components/dashboard/diff";
import { room, widen, type Line } from "@/lib/diff";
import { Swatch } from "@/components/dashboard/swatch";
import type { Severity } from "@/lib/review";
import { Markdown } from "./markdown";
import { MarkdownEditor, type Person } from "./markdown-editor";

// A comment on one line: suggested by the agent, or written by you. Only kept ones are sent.
type Note = {
  id: string;
  path: string;
  line: number;
  side: "LEFT" | "RIGHT";
  body: string;
  severity?: Severity;
  by: "agent" | "you";
  kept: boolean;
  head?: string;
};
type Spot = Pick<Note, "path" | "line" | "side" | "head">;

const severities: Record<Severity, { label: string; swatch: string }> = {
  major: { label: "Major", swatch: "bg-coral" },
  minor: { label: "Minor", swatch: "bg-amber" },
  question: { label: "Question", swatch: "bg-lilac" },
  nit: { label: "Nit", swatch: "bg-ink-400" },
};

const Notes = createContext<{
  notes: Note[];
  draft: Spot | null;
  setDraft: (spot: Spot | null) => void;
  add: (spot: Spot, body: string) => void;
  change: (id: string, patch: Partial<Note>) => void;
  remove: (id: string) => void;
  // Text in an open comment box, by note id or "new". The diff lines unmount when the view changes
  // or a file is collapsed, and the text must outlive that.
  typing: Map<string, string>;
  mentions?: (query: string) => Promise<Person[]>;
}>({
  notes: [],
  draft: null,
  setDraft: () => {},
  add: () => {},
  change: () => {},
  remove: () => {},
  typing: new Map(),
});

function Prose({ text }: { text: string }) {
  return text.split("`").map((part, index) =>
    index % 2 ? (
      <code key={index} className="rounded-xs bg-ink-800 px-1 font-mono text-sm text-foreground">
        {part}
      </code>
    ) : (
      part
    ),
  );
}

function Editor({
  id,
  start = "",
  action,
  original,
  onSave,
  onCancel,
}: {
  id: string;
  start?: string;
  action: string;
  original?: string;
  onSave: (body: string) => void;
  onCancel: () => void;
}) {
  const { typing, mentions } = use(Notes);
  const [body, setBody] = useState(typing.get(id) ?? start);
  const done = (then: () => void) => {
    typing.delete(id);
    then();
  };

  return (
    <div className="flex flex-col gap-2">
      <MarkdownEditor
        autoFocus
        label="Comment"
        value={body}
        onChange={(next) => {
          typing.set(id, next);
          setBody(next);
        }}
        original={original}
        mentions={mentions}
      />
      <div className="flex justify-end gap-2">
        <Button onClick={() => done(onCancel)}>Cancel</Button>
        <Button data-variant="primary" disabled={!body.trim()} onClick={() => done(() => onSave(body.trim()))}>
          {action}
        </Button>
      </div>
    </div>
  );
}

function NoteCard({ note, original }: { note: Note; original?: string }) {
  const { change, remove, typing } = use(Notes);
  const [editing, setEditing] = useState(typing.has(note.id));

  return (
    <article
      id={`note-${note.id}`}
      className={`flex scroll-mt-24 flex-col gap-2 rounded-xl border border-border bg-background p-4 ${note.kept ? "" : "opacity-50"}`}
    >
      <header className="flex items-center gap-2 text-sm text-muted-foreground">
        {note.by === "agent" ? (
          <BotIcon aria-hidden="true" className="size-4" />
        ) : (
          <UserIcon aria-hidden="true" className="size-4" />
        )}
        {note.by === "agent" ? "Suggested" : "You"}
        {note.severity && (
          <span className="flex items-center gap-1.5 text-foreground">
            <Swatch square className={severities[note.severity].swatch} />
            {severities[note.severity].label}
          </span>
        )}
        {!note.kept && <span>Discarded, will not be sent</span>}
        <span className="ml-auto flex gap-1">
          {note.kept && !editing && (
            <Button data-variant="quiet" onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
          {note.by === "agent" ? (
            <Button data-variant="quiet" onClick={() => change(note.id, { kept: !note.kept })}>
              {note.kept ? "Discard" : "Restore"}
            </Button>
          ) : (
            <Button
              data-variant="quiet"
              onClick={() => {
                typing.delete(note.id);
                remove(note.id);
              }}
            >
              Delete
            </Button>
          )}
        </span>
      </header>
      {editing ? (
        <Editor
          id={note.id}
          start={note.body}
          original={original}
          action="Save"
          onCancel={() => setEditing(false)}
          onSave={(body) => {
            change(note.id, { body });
            setEditing(false);
          }}
        />
      ) : (
        <div className="max-w-prose font-sans text-base">
          <Markdown text={note.body} original={original} />
        </div>
      )}
    </article>
  );
}

// With `load` (the new file, line by line) each hunk can show more of the file around it, as on GitHub.
function Lines({ path, lines: given, load }: { path: string; lines: Line[]; load?: () => Promise<string[]> }) {
  const { notes, draft, setDraft, add } = use(Notes);
  const [wide, setWide] = useState<Line[] | null>(null);
  const [length, setLength] = useState<number>();
  const [problem, setProblem] = useState("");
  const file = useRef<Promise<string[]>>(undefined);
  const lines = wide ?? given;
  const more = (index: number, way: "up" | "down") =>
    void (file.current ??= load!()).then(
      (text) => {
        setProblem("");
        setLength(text.length);
        setWide((now) => widen(now ?? given, text, index, way));
      },
      (error) => {
        file.current = undefined;
        setProblem(error instanceof Error ? error.message : "Could not read the file.");
      },
    );
  const arrow = (index: number, way: "up" | "down") => (
    <Button
      data-variant="quiet"
      aria-label={way === "up" ? "Show the lines above" : "Show the lines below"}
      onClick={() => more(index, way)}
    >
      {way === "up" ? (
        <ChevronsUpIcon aria-hidden="true" className="size-4" />
      ) : (
        <ChevronsDownIcon aria-hidden="true" className="size-4" />
      )}
    </Button>
  );
  const rest = load ? room(lines, lines.length).from : 0;

  return (
    <div className="@container overflow-x-auto font-mono text-sm leading-6">
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((line, index) => {
            // GitHub takes a comment only on a line of the diff, not on one shown from the file.
            const spot: Spot | null =
              line.kind === "hunk" || line.more
                ? null
                : line.kind === "removed"
                  ? { path, line: line.before!, side: "LEFT" }
                  : { path, line: line.after!, side: "RIGHT" };
            const here = (other: Spot | null) =>
              spot && other?.path === path && other.line === spot.line && other.side === spot.side;
            const shown = notes.filter(here);

            const gap = load && line.text.startsWith("@@") ? room(lines, index) : null;
            if (gap)
              return (
                <tr key={index} className={tints.hunk}>
                  <td colSpan={3} className="px-1">
                    {gap.to >= gap.from && (
                      <span className="flex">
                        {gap.from > 1 && arrow(index, "down")}
                        {arrow(index, "up")}
                      </span>
                    )}
                  </td>
                  <td className="pr-4 whitespace-pre">{line.text}</td>
                </tr>
              );

            return [
              <tr
                key={index}
                className={`group/line ${line.mark && line.kind === "same" ? "bg-lilac/10" : tints[line.kind]}`}
              >
                <td className="w-12 px-2 text-right text-subtle-foreground select-none">{line.before}</td>
                <td className="w-12 px-2 text-right text-subtle-foreground select-none">{line.after}</td>
                <td className="w-6">
                  {spot && (
                    <Button
                      data-variant="add"
                      aria-label={`Comment on line ${spot.line}`}
                      className="invisible group-hover/line:visible focus-visible:visible"
                      onClick={() => setDraft(spot)}
                    >
                      <PlusIcon aria-hidden="true" className="size-3.5" />
                    </Button>
                  )}
                </td>
                <td className="pr-4 whitespace-pre">{line.text}</td>
              </tr>,
              (shown.length > 0 || here(draft)) && (
                <tr key={`${index}-notes`}>
                  <td colSpan={4} className="border-y border-border bg-surface p-3">
                    <div data-slot="thread">
                      {shown.map((note) => (
                        <NoteCard key={note.id} note={note} original={line.text.slice(1)} />
                      ))}
                      {here(draft) && spot && (
                        <Editor
                          id="new"
                          action="Add comment"
                          original={line.text.slice(1)}
                          onCancel={() => setDraft(null)}
                          onSave={(body) => add(spot, body)}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              ),
            ];
          })}
          {load && (length === undefined || rest <= length || problem) && (
            <tr className={tints.hunk}>
              <td colSpan={3} className="px-1">
                {(length === undefined || rest <= length) && arrow(lines.length, "down")}
              </td>
              <td className="pr-4 font-sans text-coral">{problem}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export { Lines, Notes, Prose, severities };
export type { Note, Spot };
