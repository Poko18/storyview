import type { Line } from "./diff.ts";
import type { Flow, Review } from "./review.ts";

type Step = {
  kind: "note" | "run" | "ask" | "tool" | "out" | "say" | "resume" | "error" | "done";
  text: string;
};

type Event = {
  type: string;
  subtype?: string;
  session_id?: string;
  result?: string;
  message?: {
    content?: { type: string; text?: string; name?: string; input?: Record<string, unknown>; content?: unknown }[];
  };
};

// What a tool printed, cut to its first lines: the log is for following along, not for reading files.
function printed(content: unknown) {
  const text = (
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content.map((part) => (typeof part?.text === "string" ? part.text : "")).join("\n")
        : ""
  ).trim();
  const lines = text.split("\n");
  const rest = lines.length - 12;
  return lines.slice(0, 12).join("\n").slice(0, 1200) + (rest > 0 ? `\n… ${rest} more lines` : "");
}

// What one event of Claude's stream says, as lines of a terminal a person can follow: what the agent
// said, the commands it ran and what they printed. Paths lose the worktree prefix.
function told(event: Event, place: string | null): Step[] {
  if (event.type === "user")
    return (event.message?.content ?? []).flatMap((block): Step[] => {
      const text = block.type === "tool_result" ? printed(block.content) : "";
      return text ? [{ kind: "out", text: place ? text.replaceAll(place + "/", "") : text }] : [];
    });
  if (event.type !== "assistant") return [];
  return (event.message?.content ?? []).flatMap((block): Step[] => {
    // The answer itself is the review on the page, not something to read in the log.
    if (block.type === "text" && block.text?.trim().startsWith("{")) return [];
    if (block.type === "text" && block.text?.trim()) return [{ kind: "say", text: block.text.trim().slice(0, 6000) }];
    if (block.type !== "tool_use") return [];
    const input = block.input ?? {};
    const what = String(input.file_path ?? input.pattern ?? input.command ?? input.path ?? "");
    return [{ kind: "tool", text: `${block.name} ${place ? what.replaceAll(place + "/", "") : what}`.slice(0, 300) }];
  });
}

// The review object in the agent's last message. Agents sometimes wrap it in a code fence or a sentence.
function answer(text: string): Partial<Review> {
  // The widest reading first: a fence inside one of the review's own strings must not be taken for the wrapper.
  const fenced = text.match(/```(?:json)?\s*(\{[\s\S]*\})\s*```/)?.[1];
  for (const body of [text, text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1), fenced ?? ""]) {
    try {
      const value: unknown = JSON.parse(body);
      if (value && typeof value === "object" && !Array.isArray(value)) return value;
    } catch {
      // The next reading, or the error below.
    }
  }
  throw new Error("The agent did not return a review the app can read. Run it again, or pick a stronger model.");
}

const verdicts = ["approve", "request_changes", "comment"];
const severities = ["major", "minor", "nit", "question"];
const list = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);
const rows = <T>(value: T[] | undefined) => list(value).filter((item) => item && typeof item === "object");

// The agent counts steps from 1 and may point anywhere. Kept are links to a later step, which is what
// the drawing can lay out. When a step had to be dropped, the numbers no longer fit and the flow is a line.
function drawn(flow: Flow | undefined): Flow | undefined {
  const all = list(flow?.steps);
  const steps = all
    .filter((step) => typeof step?.label === "string")
    .map((step, index, kept) => ({
      label: step.label,
      note: step.note ? String(step.note) : undefined,
      changed: Boolean(step.changed),
      next:
        Array.isArray(step.next) && kept.length === all.length
          ? [...new Set(step.next.map((to) => Number(to) - 1))].filter(
              (to) => Number.isInteger(to) && to > index && to < kept.length,
            )
          : undefined,
    }));
  return steps.length > 1 ? { title: String(flow?.title ?? ""), steps } : undefined;
}

// A review the page can render: every list present, every value of a kind it knows, and nothing that
// points outside the diff. `lines` holds the parsed diff of each changed file.
function fitted(
  written: Partial<Review>,
  lines: Record<string, Line[]>,
): Omit<Review, "agent" | "model" | "effort" | "createdAt" | "head"> {
  if (typeof written.summary !== "string" || !written.summary.trim()) throw new Error("The review has no summary.");
  // The page puts a comment on the old side only at a removed line, and on the new side anywhere else.
  const changed = (file: unknown) => typeof file === "string" && Object.hasOwn(lines, file);
  const shown = (file: string, line: number, side: "LEFT" | "RIGHT") =>
    changed(file) &&
    lines[file].some((row) => (side === "LEFT" ? row.kind === "removed" && row.before : row.after) === line);
  return {
    verdict: verdicts.includes(String(written.verdict)) ? written.verdict! : "comment",
    reason: String(written.reason ?? ""),
    reply: written.reply ? String(written.reply) : undefined,
    summary: written.summary,
    body: String(written.body ?? ""),
    flow: drawn(written.flow),
    // Ids are given here: the page finds a chapter or a comment by its id, so two must never share one.
    chapters: rows(written.chapters).map((chapter, index) => ({
      id: `chapter-${index + 1}`,
      title: String(chapter.title ?? `Part ${index + 1}`),
      story: String(chapter.story ?? ""),
      risk: ["low", "medium", "high"].includes(chapter.risk) ? chapter.risk : "low",
      check: list(chapter.check).map(String),
      blocks: rows(chapter.blocks)
        .filter((block) => changed(block.path))
        .map((block) => ({
          path: block.path,
          start: Number(block.start),
          end: Number(block.end),
          side: block.side === "LEFT" ? ("LEFT" as const) : ("RIGHT" as const),
          note: String(block.note ?? ""),
        }))
        .filter((block) =>
          lines[block.path].some((row) => {
            const line = block.side === "LEFT" ? row.before : row.after;
            return line !== undefined && line >= block.start && line <= block.end;
          }),
        ),
      flow: drawn(chapter.flow),
    })),
    mechanical: rows(written.mechanical)
      .filter((item) => changed(item?.path))
      .map((item) => ({ path: item.path, note: String(item.note ?? "") })),
    comments: rows(written.comments)
      .map((comment, index) => ({
        id: `c${index + 1}`,
        path: String(comment.path),
        line: Number(comment.line),
        side: comment.side === "LEFT" ? ("LEFT" as const) : ("RIGHT" as const),
        severity: severities.includes(comment.severity) ? comment.severity : "minor",
        body: String(comment.body ?? "").trim(),
      }))
      .filter((comment) => comment.body && shown(comment.path, comment.line, comment.side)),
  };
}

export { answer, fitted, told };
export type { Event, Step };
