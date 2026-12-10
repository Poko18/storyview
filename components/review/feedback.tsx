import { Button } from "@ui-sdk/react/button";
import { useState } from "react";
import type { Remark, Review, Thread } from "@/lib/github";
import { Markdown } from "./markdown";

// `done`: the pull request is merged or closed, so there is nothing left to address.
type Feedback = { reviews: Review[]; threads: Thread[]; comments: Remark[]; done?: boolean };

const states: Record<string, { label: string; className: string }> = {
  APPROVED: { label: "approved", className: "text-positive" },
  CHANGES_REQUESTED: { label: "asked for changes", className: "text-coral" },
  DISMISSED: { label: "review dismissed", className: "text-subtle-foreground" },
};

function Said({ who, at, url, state, body }: { who: string; at: string; url?: string; state?: string; body: string }) {
  // GitHub does not show a comment's HTML comments, which bots use for their own records.
  const text = body.replace(/<!--[\s\S]*?-->/g, "").trim();
  const long = text.length > 800;
  const [all, setAll] = useState(false);
  return (
    <li className="flex flex-col gap-1">
      <p className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground">{who}</span>{" "}
        {state && <span className={states[state]?.className}>{states[state]?.label ?? "commented"} </span>}
        {url ? (
          <a href={url} target="_blank" rel="noreferrer">
            {at}
          </a>
        ) : (
          at
        )}
      </p>
      {text && (
        <div className={long && !all ? "max-h-48 overflow-hidden" : undefined}>
          <Markdown text={text} />
        </div>
      )}
      {long && (
        <Button data-variant="quiet" className="self-start" onClick={() => setAll(!all)}>
          {all ? "Show less" : "Show all"}
        </Button>
      )}
    </li>
  );
}

function Threads({ threads }: { threads: Thread[] }) {
  return threads.map((thread, index) => (
    <li key={index} className="flex flex-col gap-3 border-l border-border pl-4">
      <p className="font-mono text-sm text-subtle-foreground">
        {thread.path}
        {thread.line ? `:${thread.line}` : ""}
        {thread.outdated && " (outdated)"}
      </p>
      <ul className="flex flex-col gap-3">
        {thread.comments.map((said) => (
          <Said key={said.url} who={said.author.login} at={said.at} url={said.url} body={said.body} />
        ))}
      </ul>
    </li>
  ));
}

// What people said on the pull request: their reviews, the threads on its lines and its conversation.
function Feedback({ feedback, onFix }: { feedback: Feedback; onFix?: () => void }) {
  const open = feedback.threads.filter((thread) => !thread.resolved);
  const resolved = feedback.threads.filter((thread) => thread.resolved);
  const reviews = feedback.reviews.filter((review) => review.body.trim() || review.state !== "COMMENTED");
  const comments = feedback.comments.filter((said) => said.body.trim());
  if (!reviews.length && !feedback.threads.length && !comments.length) return null;
  return (
    <section aria-label="Feedback" className="flex flex-col gap-6 rounded-3xl border border-border bg-surface p-6">
      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto flex flex-col">
          <span className="font-medium">Feedback</span>
          <span className="text-sm text-muted-foreground">
            {open.length} open {open.length === 1 ? "thread" : "threads"}
            {resolved.length ? `, ${resolved.length} resolved` : ""}, {reviews.length}{" "}
            {reviews.length === 1 ? "review" : "reviews"}, {comments.length}{" "}
            {comments.length === 1 ? "comment" : "comments"}
          </span>
        </p>
        {onFix && !feedback.done && <Button onClick={onFix}>Address the feedback</Button>}
      </div>
      {reviews.length > 0 && (
        <ul className="flex flex-col gap-4">
          {reviews.map((review, index) => (
            <Said key={index} who={review.author.login} at={review.at} state={review.state} body={review.body} />
          ))}
        </ul>
      )}
      {open.length > 0 && (
        <ul className="flex flex-col gap-6">
          <Threads threads={open} />
        </ul>
      )}
      {comments.length > 0 && (
        <ul className="flex flex-col gap-4">
          {comments.map((said) => (
            <Said key={said.url} who={said.author.login} at={said.at} url={said.url} body={said.body} />
          ))}
        </ul>
      )}
      {resolved.length > 0 && (
        <details className="flex flex-col gap-4">
          <summary className="cursor-pointer text-sm text-muted-foreground">
            {resolved.length} resolved {resolved.length === 1 ? "thread" : "threads"}
          </summary>
          <ul className="mt-4 flex flex-col gap-6">
            <Threads threads={resolved} />
          </ul>
        </details>
      )}
    </section>
  );
}

export { Feedback };
