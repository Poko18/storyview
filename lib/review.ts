import { copyFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { Target } from "./agents.ts";
import { read, write } from "./db.ts";

// Where an agent writes its review of a pull request, in the app or with the skill, for the app to read.
// Outside every repository, so no checkout gets a file of the app's.
const reviewFile = (pull: Target) =>
  path.join(
    homedir(),
    ".storyview",
    "reviews",
    pull.owner.toLowerCase(),
    pull.repository.toLowerCase(),
    `${pull.number}.json`,
  );

// The screenshots of a review, beside its file, so they outlive the folder the agent took them in.
const shotsDir = (pull: Target) => reviewFile(pull).replace(/\.json$/, ".shots");

// Copies the screenshots the agent saved in `folder`, when given, and names those the review can show.
function keepShots(pull: Target, folder?: string) {
  const to = shotsDir(pull);
  if (folder)
    try {
      const from = path.join(folder, ".storyview", "shots");
      for (const name of readdirSync(from))
        if (/^[\w.-]+\.(png|jpe?g|webp|gif)$/i.test(name) && statSync(path.join(from, name)).size <= 20_000_000) {
          mkdirSync(to, { recursive: true });
          copyFileSync(path.join(from, name), path.join(to, name));
        }
    } catch {}
  try {
    return readdirSync(to);
  } catch {
    return [];
  }
}

// What the review agent writes for one pull request. `skills/storyview/SKILL.md` tells the agent how.
type Severity = "major" | "minor" | "nit" | "question";
type Risk = "low" | "medium" | "high";
type Verdict = "approve" | "request_changes" | "comment";

// Lines are those of the new file, or of the old file when `side` is "LEFT".
type Block = { path: string; start: number; end: number; side?: "LEFT" | "RIGHT"; note: string };
// A flow in the order it runs. `changed` marks the steps this pull request touches. `next` holds the
// places in `steps` (from 0) a step hands over to: always later ones, and the step after it when left out.
type Flow = { title: string; steps: { label: string; note?: string; changed?: boolean; next?: number[] }[] };
type Chapter = {
  id: string;
  title: string;
  risk: Risk;
  story: string;
  check: string[];
  blocks: Block[];
  flow?: Flow;
  // Shown under the story: an image of the description by its address, or a screenshot as `shots/<name>`.
  images?: { src: string; caption: string }[];
};
type Suggestion = {
  id: string;
  path: string;
  line: number;
  side?: "LEFT" | "RIGHT";
  severity: Severity;
  body: string;
};
type Test = { run: string; expect: string };
type Review = {
  agent: string;
  model: string;
  effort: string;
  createdAt: string;
  head: string;
  verdict: Verdict;
  reason: string;
  // What you asked the agent for this review, and its answer.
  asked?: string;
  reply?: string;
  summary: string;
  // Optional steps a tester can follow on a running system, and what they see when it works.
  test?: Test[];
  flow?: Flow;
  body: string;
  chapters: Chapter[];
  mechanical: { path: string; note: string }[];
  comments: Suggestion[];
};
type Sent = { at: string; url: string };

// Your edits on top of the agent's review. Kept so a reload or a closed tab loses nothing.
type Draft = {
  verdict: string;
  body: string;
  notes: {
    id: string;
    path: string;
    line: number;
    side: "LEFT" | "RIGHT";
    body: string;
    severity?: Severity;
    by: "agent" | "you";
    kept: boolean;
    // The commit the comment was written at: its line number is that of this commit's diff.
    head?: string;
  }[];
};

const parsed = <T>(text: string | null) => (text ? (JSON.parse(text) as T) : null);
const savedReview = (pull: Target) => parsed<Review>(read(pull, "review"));
const savedDraft = (pull: Target) => parsed<Draft>(read(pull, "draft"));
const savedSent = (pull: Target) => parsed<Sent>(read(pull, "sent"));

const own = (draft: Draft | null) => draft?.notes.filter((note) => note.by === "you") ?? [];

// The draft a review starts from when you already have edits of your own: the agent's comments, then yours.
const joined = (review: Review, mine: Draft["notes"], typed: Partial<Draft> = {}): Draft => ({
  verdict: typed.verdict ?? review.verdict,
  body: typed.body ?? review.body,
  notes: [
    ...review.comments.map((comment) => ({
      side: "RIGHT" as const,
      ...comment,
      by: "agent" as const,
      kept: true,
      head: review.head,
    })),
    ...mine,
  ],
});

// A new review starts from a clean sheet: edits made on the old one do not fit it, and it is not sent yet.
// Except what you wrote yourself: your comments stay, and so do a summary and a verdict you changed.
function saveReview(pull: Target, review: Review) {
  const [before, old] = [savedReview(pull), savedDraft(pull)];
  const typed = {
    // An empty summary is not an edit: the page clears it once a review is sent.
    body: old?.body.trim() && old.body !== before?.body ? old.body : undefined,
    // A verdict that already went to GitHub is not a choice for the next review.
    verdict: old && !savedSent(pull) && old.verdict !== (before?.verdict ?? "comment") ? old.verdict : undefined,
  };
  const yours = own(old).length || typed.body !== undefined || typed.verdict !== undefined;
  write(pull, "review", JSON.stringify(review));
  write(pull, "draft", yours ? JSON.stringify(joined(review, own(old), typed)) : null);
  write(pull, "sent", null);
}

// `of` is the review the edits were made on. A page still showing an older review must not overwrite the
// sheet of a newer one. From such a late save only what is yours is taken: your comments as they now
// are, and the summary and verdict when `typed` says you changed them.
function saveDraft(
  pull: Target,
  of: string | null,
  draft: Draft,
  typed: { body: boolean; verdict: boolean } = { body: false, verdict: false },
  // The send the page knows of. A page that missed a send still shows what went out as waiting,
  // and its save would queue that for a second send.
  sent: string | null = savedSent(pull)?.at ?? null,
) {
  const review = savedReview(pull);
  if ((review?.createdAt ?? null) === of) {
    if ((savedSent(pull)?.at ?? null) !== sent) return "stale";
    return void write(pull, "draft", JSON.stringify(draft));
  }
  if (!review) return;
  const now = savedDraft(pull) ?? joined(review, []);
  const next: Draft = {
    verdict: typed.verdict ? draft.verdict : now.verdict,
    body: typed.body ? draft.body : now.body,
    notes: [
      ...now.notes.filter((note) => note.by === "agent"),
      // A comment unchecked here, for example because it was sent, is not checked again by a page that
      // does not know of it.
      ...own(draft).map((note) =>
        now.notes.some((other) => other.id === note.id && !other.kept) ? { ...note, kept: false } : note,
      ),
    ],
  };
  if (JSON.stringify(next) !== JSON.stringify(now)) write(pull, "draft", JSON.stringify(next));
}

// What went out is unchecked and the summary cleared here, not only on the page, so a closed tab cannot
// leave it queued for a second send.
type Place = { path: string; line: number; side: "LEFT" | "RIGHT"; body: string };

// Only what went out: the page that sent it may have shown an older review than the one saved by now.
function markSent(pull: Target, url: string, out: { body: string; comments: Place[] }) {
  const review = savedReview(pull);
  const draft = savedDraft(pull) ?? (review && joined(review, []));
  if (draft) {
    const same = (a: Place, b: Place) =>
      a.path === b.path && a.line === b.line && a.side === b.side && a.body === b.body;
    const notes = draft.notes.map((note) =>
      out.comments.some((sent) => same(sent, note)) ? { ...note, kept: false } : note,
    );
    const body = draft.body.trim() === out.body ? "" : draft.body;
    write(pull, "draft", JSON.stringify({ ...draft, body, notes } satisfies Draft));
  }
  const sent: Sent = { at: new Date().toISOString(), url };
  write(pull, "sent", JSON.stringify(sent));
  return sent;
}

export { keepShots, markSent, reviewFile, saveDraft, saveReview, savedDraft, savedReview, savedSent, shotsDir };
export type { Block, Draft, Flow, Review, Risk, Sent, Severity, Test, Verdict };
