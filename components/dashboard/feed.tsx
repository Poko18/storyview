"use client";

import {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTime,
  TimelineTitle,
} from "@ui-sdk/react/timeline";
import {
  CircleCheckIcon,
  CircleDotIcon,
  CircleXIcon,
  EyeIcon,
  GitCommitHorizontalIcon,
  GitMergeIcon,
  MessageSquareIcon,
  MessageSquareWarningIcon,
  RotateCcwIcon,
  UploadIcon,
  UserPlusIcon,
} from "lucide-react";
import Link from "next/link";
import type { Happening } from "@/lib/github";
import { Face } from "./pull-card";

type Event = Happening & { when: string; day: string; fresh?: boolean };

const reviews: Record<string, { did: string; icon: React.ReactNode; tone: string }> = {
  APPROVED: { did: "approved", icon: <CircleCheckIcon />, tone: "text-mint" },
  CHANGES_REQUESTED: { did: "requested changes", icon: <MessageSquareWarningIcon />, tone: "text-amber" },
};
const look = (event: Event): { did: string; icon: React.ReactNode; tone: string } =>
  ({
    commits: {
      did: `pushed ${event.count === 1 ? "a commit" : `${event.count} commits`}`,
      icon: <GitCommitHorizontalIcon />,
      tone: "text-muted-foreground",
    },
    comment: { did: "commented", icon: <MessageSquareIcon />, tone: "text-muted-foreground" },
    review: reviews[event.state ?? ""] ?? { did: "reviewed", icon: <EyeIcon />, tone: "text-lilac" },
    merged: { did: "merged it", icon: <GitMergeIcon />, tone: "text-iris" },
    closed: { did: "closed it", icon: <CircleXIcon />, tone: "text-coral" },
    reopened: { did: "reopened it", icon: <RotateCcwIcon />, tone: "text-mint" },
    requested: { did: `asked ${event.text ?? "someone"} to review`, icon: <UserPlusIcon />, tone: "text-sun" },
    pushed: { did: "force-pushed", icon: <UploadIcon />, tone: "text-amber" },
    ready: { did: "marked it ready for review", icon: <CircleDotIcon />, tone: "text-mint" },
  })[event.kind];

// What happened, newest first: under each day one card per pull request, with its events on a line.
function Feed({ events }: { events: Event[] }) {
  const days = [...new Set(events.map((event) => event.day))];
  return (
    <div className="flex flex-col gap-8">
      {days.map((day) => {
        const today = events.filter((event) => event.day === day);
        const pulls = [...new Set(today.map((event) => `${event.pull.repository}#${event.pull.number}`))];
        return (
          <section key={day} aria-label={day} className="flex flex-col gap-3">
            <h3 className="flex items-center gap-3 text-sm text-subtle-foreground">
              {day}
              <span className="h-px flex-1 bg-border" />
              {today.length} {today.length === 1 ? "event" : "events"}
            </h3>
            <div className="@container">
              <div className="grid items-start gap-3 @5xl:grid-cols-2">
                {pulls.map((key) => {
                  const mine = today.filter((event) => `${event.pull.repository}#${event.pull.number}` === key);
                  const { pull } = mine[0];
                  return (
                    <article key={key} className="flex flex-col gap-4 rounded-2xl bg-raised p-5">
                      <Link href={`/pulls/${pull.repository}/${pull.number}`} className="group flex flex-col gap-1">
                        <span className="text-sm text-muted-foreground">
                          {pull.repository.split("/")[1]} <span className="text-subtle-foreground">#{pull.number}</span>
                        </span>
                        <span className="line-clamp-2 font-medium group-hover:underline">{pull.title}</span>
                      </Link>
                      <Timeline aria-label={`Activity on ${pull.title}`}>
                        {mine.map((event) => (
                          <TimelineItem key={event.id}>
                            <TimelineMarker className={look(event).tone}>{look(event).icon}</TimelineMarker>
                            <TimelineConnector />
                            <TimelineTitle className="flex flex-wrap items-center gap-x-2 font-normal">
                              <Face person={event.actor} className="size-5" />
                              <span className="font-medium">{event.actor.login}</span>
                              <span className="text-muted-foreground">{look(event).did}</span>
                              {event.fresh && (
                                <span className="rounded-full bg-iris px-2 text-xs text-ink-950">New</span>
                              )}
                            </TimelineTitle>
                            <TimelineTime dateTime={event.at}>{event.when}</TimelineTime>
                            {event.text && event.kind !== "requested" && (
                              <TimelineDescription className="line-clamp-3">{event.text}</TimelineDescription>
                            )}
                          </TimelineItem>
                        ))}
                      </Timeline>
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}

export { Feed };
export type { Event };
