"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTime,
  TimelineTitle,
} from "@ui-sdk/react/timeline";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Happening } from "@/lib/github";

const reviewed: Record<string, string> = {
  APPROVED: "approved",
  CHANGES_REQUESTED: "requested changes on",
  COMMENTED: "reviewed",
  DISMISSED: "had a review dismissed on",
};
const did = (event: Happening) =>
  ({
    commits: `pushed ${event.count === 1 ? "a commit" : `${event.count} commits`} to`,
    comment: "commented on",
    review: reviewed[event.state ?? ""] ?? "reviewed",
    merged: "merged",
    closed: "closed",
    reopened: "reopened",
    requested: `asked ${event.text ?? "someone"} to review`,
    pushed: "force-pushed",
    ready: "marked ready for review",
  })[event.kind];

const SEEN = "storyview-activity-seen";

// What happened on your pull requests, newest first. Events since your last visit are marked.
function Activity({
  events,
  me,
  now,
}: {
  events: (Happening & { when: string; day: string })[];
  me: string;
  now: string;
}) {
  const [who, setWho] = useState("people");
  // The time of the last visit, read after the first paint so the server and the browser draw the same.
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    let before = "";
    try {
      before = localStorage.getItem(SEEN) ?? "";
      localStorage.setItem(SEEN, now);
    } catch {}
    queueMicrotask(() => setSeen(before));
  }, [now]);

  const shown = events.filter(
    (event) => who === "all" || (event.actor.login !== me && (who === "bots" || !event.actor.bot)),
  );
  const fresh = (event: Happening) => Boolean(seen) && event.at > seen!;
  const days = [...new Set(shown.map((event) => event.day))];

  return (
    <section aria-label="Activity" className="shrink-0 overflow-hidden rounded-3xl border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 px-8 py-6">
        <h2 className="flex items-baseline gap-3 text-xl font-medium">
          Activity
          {shown.some(fresh) && (
            <span className="text-sm font-normal text-lilac">
              {shown.filter(fresh).length} new since your last visit
            </span>
          )}
        </h2>
        <SegmentedControl aria-label="Whose activity" value={who} onValueChange={(next) => setWho(next ?? who)}>
          <SegmentedControlIndicator />
          <SegmentedControlItem value="people">People</SegmentedControlItem>
          <SegmentedControlItem value="bots">People and bots</SegmentedControlItem>
          <SegmentedControlItem value="all">Everything</SegmentedControlItem>
        </SegmentedControl>
      </div>
      {shown.length === 0 && (
        <p className="border-t border-border p-8 text-center text-muted-foreground">
          Nothing in the last two weeks on the pull requests you are part of.
        </p>
      )}
      {days.map((day) => (
        <div key={day} className="border-t border-border px-8 py-6">
          <h3 className="pb-4 text-sm text-subtle-foreground">{day}</h3>
          <Timeline aria-label={`Activity on ${day}`}>
            {shown
              .filter((event) => event.day === day)
              .map((event) => (
                <TimelineItem key={event.id}>
                  <TimelineMarker />
                  <TimelineConnector />
                  <TimelineTitle className="flex flex-wrap items-center gap-x-2 gap-y-1 font-normal">
                    <Avatar className="size-5">
                      {event.actor.avatar && <AvatarImage src={event.actor.avatar} alt="" />}
                      <AvatarFallback>{event.actor.login[0].toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <span className="font-medium">{event.actor.login}</span>
                    <span className="text-muted-foreground">{did(event)}</span>
                    <Link
                      href={`/pulls/${event.pull.repository}/${event.pull.number}`}
                      className="min-w-0 truncate hover:underline"
                    >
                      {event.pull.title}
                    </Link>
                    <span className="text-sm whitespace-nowrap text-subtle-foreground">
                      {event.pull.repository.split("/")[1]} #{event.pull.number}
                    </span>
                  </TimelineTitle>
                  <TimelineTime dateTime={event.at} className={fresh(event) ? "text-lilac" : ""}>
                    {event.when}
                  </TimelineTime>
                  {event.text && event.kind !== "requested" && (
                    <TimelineDescription className="line-clamp-2">{event.text}</TimelineDescription>
                  )}
                </TimelineItem>
              ))}
          </Timeline>
        </div>
      ))}
    </section>
  );
}

export { Activity };
