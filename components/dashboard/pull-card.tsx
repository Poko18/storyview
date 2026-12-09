import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { ClockIcon, MessageSquareIcon, SparklesIcon } from "lucide-react";
import Link from "next/link";
import type { Owner, PullRequest } from "@/lib/github";
import { checks } from "./data";
import { Swatch } from "./swatch";

function Face({ person, className = "size-6" }: { person: Owner; className?: string }) {
  return (
    <Avatar className={className} title={person.login}>
      {person.avatar && <AvatarImage src={person.avatar} alt={person.login} />}
      <AvatarFallback>{person.login[0].toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

// What stands between a pull request and its merge, as short labels.
const holds = (row: PullRequest) =>
  [
    row.conflict && { label: "Conflicts", tone: "text-coral" },
    row.checks === "failing" && { label: "Checks failing", tone: "text-coral" },
    row.verdict === "changes" && { label: "Changes requested", tone: "text-amber" },
    row.unresolved > 0 && {
      label: `${row.unresolved} open ${row.unresolved === 1 ? "thread" : "threads"}`,
      tone: "text-amber",
    },
    row.verdict !== "draft" &&
      row.verdict !== "approved" &&
      row.reviewers.length === 0 &&
      !row.reviewed && { label: "No reviewer", tone: "text-sun" },
    row.verdict === "approved" && { label: "Approved", tone: "text-mint" },
  ].filter((hold) => hold !== false);

// A pull request as a card of a board: where it is, what holds it, who is on it, and the agent's part.
function PullCard({ row }: { row: PullRequest }) {
  const done = row.agent === "reviewed" || row.agent === "sent";
  return (
    <li>
      <Link
        href={`/pulls/${row.repository}/${row.number}`}
        className="flex flex-col gap-3 rounded-2xl border border-transparent bg-raised p-4 hover:border-border-strong"
      >
        <span className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
          <span className="truncate">
            {row.repository.split("/")[1]} <span className="text-subtle-foreground">#{row.number}</span>
          </span>
          <Face person={row.author} />
        </span>
        <span className="line-clamp-2 font-medium">{row.title}</span>
        {(holds(row).length > 0 || done) && (
          <span className="flex flex-wrap gap-1.5">
            {done && (
              <span className="flex items-center gap-1.5 rounded-full bg-ink-700 px-2.5 py-0.5 text-sm text-lilac">
                <SparklesIcon aria-hidden="true" className="size-3.5" />
                {row.agent === "sent" ? "Review sent" : "Story ready"}
              </span>
            )}
            {holds(row).map((hold) => (
              <span key={hold.label} className={`rounded-full bg-ink-700 px-2.5 py-0.5 text-sm ${hold.tone}`}>
                {hold.label}
              </span>
            ))}
          </span>
        )}
        {row.agent === "working" && (
          <Progress aria-label="Agent at work" className="flex flex-col gap-1.5 text-sm text-lilac">
            <span className="flex items-center gap-1.5">
              <SparklesIcon aria-hidden="true" className="size-3.5" />
              Agent at work
            </span>
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        )}
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm whitespace-nowrap text-subtle-foreground">
          <span className="flex items-center gap-1.5">
            <ClockIcon aria-hidden="true" className="size-3.5" />
            {row.updated}
          </span>
          <span className="flex items-center gap-1.5">
            <MessageSquareIcon aria-hidden="true" className="size-3.5" />
            {row.threads}
          </span>
          <span className="flex items-center gap-1.5">
            <Swatch className={checks[row.checks].swatch} />
            {checks[row.checks].label}
          </span>
          <span className="ml-auto flex -space-x-1.5">
            {row.reviewers.slice(0, 4).map((person) => (
              <Face key={person.login} person={person} className="size-5 ring-2 ring-raised" />
            ))}
          </span>
        </span>
      </Link>
    </li>
  );
}

export { Face, PullCard };
