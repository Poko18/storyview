import "server-only";
import type { Target } from "@/lib/agents";
import { read, write } from "@/lib/db";

// What the review agent writes for one pull request. `skills/review-pr/SKILL.md` tells the agent how.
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
};
type Suggestion = {
  id: string;
  path: string;
  line: number;
  side?: "LEFT" | "RIGHT";
  severity: Severity;
  body: string;
};
type Review = {
  agent: string;
  model: string;
  effort: string;
  createdAt: string;
  head: string;
  verdict: Verdict;
  reason: string;
  summary: string;
  flow?: Flow;
  body: string;
  chapters: Chapter[];
  mechanical: { path: string; note: string }[];
  comments: Suggestion[];
};
type Sent = { at: string; url: string };

// Your edits on top of the agent's review. Kept so a reload or a closed tab loses nothing.
type Draft = {
  // The commit the edits were made at: their line numbers are those of its diff.
  head?: string;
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
  }[];
};

const parsed = <T>(text: string | null) => (text ? (JSON.parse(text) as T) : null);
const savedReview = (pull: Target) => parsed<Review>(read(pull, "review"));
const savedDraft = (pull: Target) => parsed<Draft>(read(pull, "draft"));
const savedSent = (pull: Target) => parsed<Sent>(read(pull, "sent"));

const own = (draft: Draft | null) => draft?.notes.filter((note) => note.by === "you") ?? [];

// The draft a review starts from when you already have comments of your own: the agent's, then yours.
const joined = (review: Review, mine: Draft["notes"], head = review.head): Draft => ({
  head,
  verdict: review.verdict,
  body: review.body,
  notes: [
    ...review.comments.map((comment) => ({ side: "RIGHT" as const, ...comment, by: "agent" as const, kept: true })),
    ...mine,
  ],
});

// A new review starts from a clean sheet: edits made on the old one do not fit it, and it is not sent yet.
// Except the comments you wrote yourself: those stay, with the commit they were written at.
function saveReview(pull: Target, review: Review) {
  const old = savedDraft(pull);
  write(pull, "review", JSON.stringify(review));
  write(pull, "draft", own(old).length ? JSON.stringify(joined(review, own(old), old?.head)) : null);
  write(pull, "sent", null);
}

// `of` is the review the edits were made on. A page still showing an older review must not overwrite the
// sheet of a newer one, so from such a late save only your own new comments are taken.
function saveDraft(pull: Target, of: string | null, draft: Draft) {
  const review = savedReview(pull);
  if ((review?.createdAt ?? null) === of) return write(pull, "draft", JSON.stringify(draft));
  if (!review) return;
  const now = savedDraft(pull) ?? joined(review, []);
  const late = own(draft).filter((note) => !now.notes.some((other) => other.id === note.id));
  if (late.length)
    write(pull, "draft", JSON.stringify({ ...now, head: draft.head ?? now.head, notes: [...now.notes, ...late] }));
}

function markSent(pull: Target, url: string) {
  write(pull, "sent", JSON.stringify({ at: new Date().toISOString(), url } satisfies Sent));
}

export { markSent, saveDraft, saveReview, savedDraft, savedReview, savedSent };
export type { Block, Chapter, Draft, Flow, Review, Risk, Sent, Severity, Suggestion, Verdict };
