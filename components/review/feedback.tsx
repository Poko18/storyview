import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Button } from "@ui-sdk/react/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { ChevronRightIcon, CircleDotIcon, GitCommitHorizontalIcon, type LucideIcon } from "lucide-react";
import { useCallback, useState, type CSSProperties, type ReactNode } from "react";
import type { Commit, Owner, Remark, Review, Thread, TimelineEvent } from "@/lib/github";
import { Markdown } from "./markdown";

// `done`: the pull request is merged or closed, so there is nothing left to address.
type Feedback = {
  reviews: Review[];
  threads: Thread[];
  comments: Remark[];
  commits: Commit[];
  events: TimelineEvent[];
  done?: boolean;
};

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
function Body({ text, original }: { text: string; original?: string }) {
  const long = text.length > 800;
  const [all, setAll] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <div className={long && !all ? "max-h-48 overflow-hidden" : undefined}>
        <Markdown text={text} original={original} />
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

// The lines a thread sits on, from the end of its diff hunk: as many new lines as it spans (GitHub shows four
// for a comment on one line), and the removed lines between them.
function sitsOn(thread: Thread) {
  const lines = (thread.hunk ?? "").split("\n").slice(1);
  const wanted = thread.start && thread.line ? thread.line - thread.start + 1 : 4;
  let kept = 0;
  let from = lines.length;
  while (from > 0 && kept < wanted) if (!lines[--from].startsWith("-")) kept++;
  const shown = lines.slice(from);
  // The new lines of the range a ```suggestion replaces.
  const replaced = thread.start ? shown : shown.slice(-1);
  return {
    shown,
    original: replaced
      .filter((line) => !line.startsWith("-"))
      .map((line) => line.slice(1))
      .join("\n"),
  };
}

// A thread on a line, as GitHub shows it under its review: open while it waits for an answer.
function ThreadCard({ thread }: { thread: Thread }) {
  const { shown, original } = sitsOn(thread);
  return (
    <Collapsible defaultOpen={!thread.resolved}>
      <CollapsibleTrigger className="group min-w-0 items-center">
        <ChevronRightIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform group-data-open:rotate-90"
        />
        <span className="min-w-0 truncate font-mono text-sm">{thread.path}</span>
        {thread.line && (
          <span className="shrink-0 text-sm text-muted-foreground">
            {thread.start && thread.start !== thread.line ? `Lines ${thread.start}–${thread.line}` : `Line ${thread.line}`}
          </span>
        )}
        <span className="ml-auto flex shrink-0 gap-2">
          {thread.outdated && <Badge>Outdated</Badge>}
          {thread.resolved && <Badge>Resolved</Badge>}
        </span>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        {thread.resolvedBy && (
          <p className="px-5 pt-3 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{thread.resolvedBy}</span> marked this conversation as resolved.
          </p>
        )}
        {shown.length > 0 && (
          <pre className="mx-5 mt-3 overflow-x-auto rounded-lg border border-border py-2 font-mono text-sm">
            {shown.map((line, index) => (
              <span
                key={index}
                className={`block px-4 ${line.startsWith("+") ? "bg-mint/10" : line.startsWith("-") ? "bg-coral/10" : ""}`}
              >
                {line || " "}
              </span>
            ))}
          </pre>
        )}
        <ul className="flex flex-col divide-y divide-border">
          {thread.comments.map((said) => (
            <li key={said.url} className="flex flex-col gap-2 px-5 py-4 text-foreground">
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Who person={said.author} size="size-5" />
                <When at={said.at} url={said.url} />
              </p>
              {visible(said.body) && <Body text={visible(said.body)} original={original} />}
            </li>
          ))}
        </ul>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function Line({ icon: Icon, who, at, children }: { icon: LucideIcon; who: Owner; at: string; children: ReactNode }) {
  return (
    <p className="flex min-w-0 items-center gap-3 px-5 text-sm text-muted-foreground">
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <Avatar className="size-5 shrink-0" title={who.login}>
        {who.avatar && <AvatarImage src={who.avatar} alt="" />}
        <AvatarFallback>{who.login[0]?.toUpperCase()}</AvatarFallback>
      </Avatar>
      {children}
      <span className="shrink-0">{at}</span>
    </p>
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

// What happened on the pull request, the way GitHub's conversation shows it, newest first: reviews, comments and commits.
function Feedback({ feedback, onFix }: { feedback: Feedback; onFix?: () => void }) {
  const ids = new Set(feedback.reviews.map((review) => review.id));
  const under = (id: string) => feedback.threads.filter((thread) => thread.review === id);
  const loose = feedback.threads.filter((thread) => !thread.review || !ids.has(thread.review));
  const entries: { time: string; review?: Review; said?: Remark; commit?: Commit; event?: TimelineEvent }[] = [
    ...feedback.reviews
      .filter((review) => visible(review.body) || review.state !== "COMMENTED" || under(review.id).length)
      .map((review) => ({ time: review.time, review })),
    ...feedback.comments.filter((said) => visible(said.body)).map((said) => ({ time: said.time, said })),
    ...feedback.commits.map((commit) => ({ time: commit.time, commit })),
    ...feedback.events.map((event) => ({ time: event.time, event })),
  ].sort((a, b) => b.time.localeCompare(a.time));
  // Folded to the height of the description above, the latest on top.
  const [all, setAll] = useState(false);
  const [tall, setTall] = useState(false);
  const [cap, setCap] = useState<number>();
  // The panel draws its content after this component, so a ref callback, not an effect, finds the list.
  const list = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    // Earlier pages stay mounted, hidden: the description is the one on screen.
    const description = [...document.querySelectorAll('[aria-label="Description"]')].find((e) => e.checkVisibility());
    const box = element.closest('[aria-label="Activity"]');
    const watcher = new ResizeObserver(() => {
      setTall(element.scrollHeight > element.clientHeight + 1);
      if (!description || !box) return;
      const height =
        description.getBoundingClientRect().height -
        (element.getBoundingClientRect().top - box.getBoundingClientRect().top);
      setCap(height > 0 ? height : undefined);
    });
    watcher.observe(element);
    if (description) watcher.observe(description);
    return () => watcher.disconnect();
  }, []);
  if (!entries.length && !loose.length) return null;
  const open = feedback.threads.filter((thread) => !thread.resolved).length;
  const approved = feedback.reviews.filter((review) => review.state === "APPROVED").length;
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const commits = feedback.commits.length;
  return (
    <Collapsible defaultOpen aria-label="Activity">
      <div className="flex items-center gap-4 pr-3">
        <CollapsibleTrigger className="group min-w-0 flex-1 items-center border-0">
          <ChevronRightIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground transition-transform group-data-open:rotate-90"
          />
          <span className="font-medium">Activity</span>
          <span className="truncate text-sm text-muted-foreground">
            {commits ? `${count(commits, "commit", "commits")}, ` : ""}
            {count(open, "open thread", "open threads")}
            {feedback.threads.length > open ? `, ${feedback.threads.length - open} resolved` : ""}
            {approved ? `, ${count(approved, "approval", "approvals")}` : ""}
          </span>
        </CollapsibleTrigger>
        {onFix && !feedback.done && (loose.length || entries.some((entry) => entry.review || entry.said)) && (
          <Button data-size="sm" onClick={onFix}>
            Address the feedback
          </Button>
        )}
      </div>
      <CollapsiblePanel className="relative">
        <div
          ref={list}
          className={`flex flex-col gap-4 border-t border-border p-5 *:shrink-0 ${all ? "pb-16" : `${cap ? "max-h-(--cap)" : "max-h-64"} overflow-hidden ${tall ? "mask-b-from-60%" : ""}`}`}
          style={cap ? ({ "--cap": `${cap}px` } as CSSProperties) : undefined}
        >
          {entries.map(({ review, said, commit, event }) =>
            event ? (
              <Line key={`${event.time}-${event.text}`} icon={CircleDotIcon} who={event.actor} at={event.at}>
                <span className="min-w-0 truncate">
                  <span className="font-medium text-foreground">{event.actor.login}</span> {event.text}
                </span>
              </Line>
            ) : commit ? (
              <Line key={commit.sha} icon={GitCommitHorizontalIcon} who={commit.author} at={commit.at}>
                <a
                  href={commit.url}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 truncate text-foreground hover:underline"
                >
                  {commit.headline}
                </a>
                <a href={commit.url} target="_blank" rel="noreferrer" className="order-last ml-auto shrink-0 font-mono">
                  {commit.sha.slice(0, 7)}
                </a>
              </Line>
            ) : review ? (
              <Entry
                key={review.id}
                who={review.author}
                action={actions[review.state]?.label ?? "reviewed"}
                at={review.at}
                url={review.url}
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
              {all ? "Show less" : "Show all activity"}
            </Button>
          </div>
        )}
      </CollapsiblePanel>
    </Collapsible>
  );
}

export { Feedback };
