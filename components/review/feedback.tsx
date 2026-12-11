import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Button } from "@ui-sdk/react/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { ChevronRightIcon } from "lucide-react";
import { useCallback, useState } from "react";
import type { Owner, Remark, Review, Thread } from "@/lib/github";
import { Markdown } from "./markdown";

// `done`: the pull request is merged or closed, so there is nothing left to address.
type Feedback = { reviews: Review[]; threads: Thread[]; comments: Remark[]; done?: boolean };

const actions: Record<string, { label: string; border?: string }> = {
  APPROVED: { label: "approved", border: "border-mint" },
  CHANGES_REQUESTED: { label: "requested changes", border: "border-coral" },
  COMMENTED: { label: "reviewed" },
  DISMISSED: { label: "left a dismissed review" },
};

// GitHub does not show a comment's HTML comments, which bots use for their own records.
const visible = (text: string) => text.replace(/<!--[\s\S]*?-->/g, "").trim();

function Who({ person, size = "size-6" }: { person: Owner; size?: string }) {
  return (
    <>
      <Avatar className={`${size} shrink-0`}>
        {person.avatar && <AvatarImage src={person.avatar} alt="" />}
        <AvatarFallback>{person.login[0]?.toUpperCase()}</AvatarFallback>
      </Avatar>
      <span className="font-medium text-foreground">{person.login}</span>
    </>
  );
}

function When({ at, url }: { at: string; url?: string }) {
  return url ? (
    <a href={url} target="_blank" rel="noreferrer" className="text-muted-foreground">
      {at}
    </a>
  ) : (
    <span>{at}</span>
  );
}

// A long body folds.
function Body({ text }: { text: string }) {
  const long = text.length > 800;
  const [all, setAll] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <div className={long && !all ? "max-h-48 overflow-hidden" : undefined}>
        <Markdown text={text} />
      </div>
      {long && (
        <Button data-variant="quiet" className="self-start" onClick={() => setAll(!all)}>
          {all ? "Show less" : "Show all"}
        </Button>
      )}
    </div>
  );
}

function Badge({ children }: { children: string }) {
  return (
    <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">{children}</span>
  );
}

// A thread on a line, as GitHub shows it under its review: open while it waits for an answer.
function ThreadCard({ thread }: { thread: Thread }) {
  return (
    <Collapsible defaultOpen={!thread.resolved}>
      <CollapsibleTrigger className="group min-w-0 items-center">
        <ChevronRightIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform group-data-open:rotate-90"
        />
        <span className="min-w-0 truncate font-mono text-sm">{thread.path}</span>
        {thread.line && <span className="shrink-0 text-sm text-muted-foreground">Line {thread.line}</span>}
        <span className="ml-auto flex shrink-0 gap-2">
          {thread.outdated && <Badge>Outdated</Badge>}
          {thread.resolved && <Badge>Resolved</Badge>}
        </span>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <ul className="flex flex-col divide-y divide-border">
          {thread.comments.map((said) => (
            <li key={said.url} className="flex flex-col gap-2 px-5 py-4 text-foreground">
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Who person={said.author} size="size-5" />
                <When at={said.at} url={said.url} />
              </p>
              {visible(said.body) && <Body text={visible(said.body)} />}
            </li>
          ))}
        </ul>
      </CollapsiblePanel>
    </Collapsible>
  );
}

// One entry of the conversation: a review with the threads it started, or a comment.
function Entry({
  who,
  action,
  at,
  url,
  border = "border-border",
  body,
  threads = [],
}: {
  who: Owner;
  action: string;
  at: string;
  url?: string;
  border?: string;
  body: string;
  threads?: Thread[];
}) {
  const text = visible(body);
  return (
    <article className={`overflow-hidden rounded-2xl border ${border}`}>
      <header
        className={`flex flex-wrap items-center gap-2 px-5 py-3 text-sm text-muted-foreground ${text || threads.length ? "border-b border-border bg-ink-750" : ""}`}
      >
        <Who person={who} />
        <span>{action}</span>
        <When at={at} url={url} />
      </header>
      {text && (
        <div className="px-5 py-4 text-foreground">
          <Body text={text} />
        </div>
      )}
      {threads.length > 0 && (
        <div className={`flex flex-col gap-3 px-5 pb-5 ${text ? "" : "pt-5"}`}>
          {threads.map((thread, index) => (
            <ThreadCard key={index} thread={thread} />
          ))}
        </div>
      )}
    </article>
  );
}

// What people said on the pull request, the way GitHub's conversation shows it, newest first.
function Feedback({ feedback, onFix }: { feedback: Feedback; onFix?: () => void }) {
  const ids = new Set(feedback.reviews.map((review) => review.id));
  const under = (id: string) => feedback.threads.filter((thread) => thread.review === id);
  const loose = feedback.threads.filter((thread) => !thread.review || !ids.has(thread.review));
  const entries = [
    ...feedback.reviews
      .filter((review) => visible(review.body) || review.state !== "COMMENTED" || under(review.id).length)
      .map((review) => ({ time: review.time, review, said: undefined })),
    ...feedback.comments
      .filter((said) => visible(said.body))
      .map((said) => ({ time: said.time, review: undefined, said })),
  ].sort((a, b) => b.time.localeCompare(a.time));
  // Folded to the height of the description, the latest on top.
  const [all, setAll] = useState(false);
  const [tall, setTall] = useState(false);
  // The panel draws its content after this component, so a ref callback, not an effect, finds the list.
  const list = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const watcher = new ResizeObserver(() => setTall(element.scrollHeight > element.clientHeight + 1));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);
  if (!entries.length && !loose.length) return null;
  const open = feedback.threads.filter((thread) => !thread.resolved).length;
  const approved = feedback.reviews.filter((review) => review.state === "APPROVED").length;
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return (
    <Collapsible defaultOpen aria-label="Feedback">
      <div className="flex items-center gap-4 pr-3">
        <CollapsibleTrigger className="group min-w-0 flex-1 items-center border-0">
          <ChevronRightIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground transition-transform group-data-open:rotate-90"
          />
          <span className="font-medium">Feedback</span>
          <span className="truncate text-sm text-muted-foreground">
            {count(open, "open thread", "open threads")}
            {feedback.threads.length > open ? `, ${feedback.threads.length - open} resolved` : ""}
            {approved ? `, ${count(approved, "approval", "approvals")}` : ""}
          </span>
        </CollapsibleTrigger>
        {onFix && !feedback.done && (
          <Button data-size="sm" onClick={onFix}>
            Address the feedback
          </Button>
        )}
      </div>
      <CollapsiblePanel className="relative">
        <div
          ref={list}
          className={`flex flex-col gap-4 border-t border-border p-5 *:shrink-0 ${all ? "pb-16" : `max-h-64 overflow-hidden ${tall ? "mask-b-from-60%" : ""}`}`}
        >
          {entries.map(({ review, said }) =>
            review ? (
              <Entry
                key={review.id}
                who={review.author}
                action={actions[review.state]?.label ?? "reviewed"}
                at={review.at}
                border={actions[review.state]?.border}
                body={review.body}
                threads={under(review.id)}
              />
            ) : (
              said && (
                <Entry
                  key={said.url}
                  who={said.author}
                  action="commented"
                  at={said.at}
                  url={said.url}
                  body={said.body}
                />
              )
            ),
          )}
          {loose.map((thread, index) => (
            <ThreadCard key={index} thread={thread} />
          ))}
        </div>
        {(tall || all) && (
          <div className="absolute inset-x-0 bottom-3 flex justify-center">
            <Button aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? "Show less" : "Show all feedback"}
            </Button>
          </div>
        )}
      </CollapsiblePanel>
    </Collapsible>
  );
}

export { Feedback };
