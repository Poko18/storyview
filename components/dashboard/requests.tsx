"use client";

import { Button } from "@ui-sdk/react/button";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { BellIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { approveRequest, dismissAll, dismissNotice, dismissRequest, reviewRequests } from "@/app/actions";
import { Start } from "@/components/review/start";
import { pullOf, pullPage } from "@/lib/agents";
import { AgentMark } from "./swatch";

type Request = Awaited<ReturnType<typeof reviewRequests>>["requests"][number];
type Notice = Awaited<ReturnType<typeof reviewRequests>>["notices"][number];

const target = (request: Request) => pullOf(request.pull)!;

// Which requests and notices this browser has already shown a notification for.
const SHOWN = "storyview-notified";
const shown = () => {
  try {
    const kept = localStorage.getItem(SHOWN);
    return kept === null ? null : (JSON.parse(kept) as string[]);
  } catch {
    return undefined;
  }
};

// Two soft notes. Browsers let a page play sound only after someone has used it, so a fresh tab stays quiet.
function chime() {
  try {
    const audio = new AudioContext();
    [880, 1320].forEach((pitch, index) => {
      const tone = audio.createOscillator();
      const level = audio.createGain();
      const start = audio.currentTime + index * 0.14;
      tone.frequency.value = pitch;
      level.gain.setValueAtTime(0.0001, start);
      level.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
      level.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
      tone.connect(level).connect(audio.destination);
      tone.start(start);
      tone.stop(start + 0.5);
    });
    setTimeout(() => void audio.close(), 1200);
  } catch {}
}

// What the bells show. A page can have two (the header and the pinned bar), so one poll feeds both: a new
// request chimes and notifies once. `fresh` counts the polls that brought something new.
type Feed = { requests: Request[]; notices: Notice[]; fresh: number };
const empty: Feed = { requests: [], notices: [], fresh: 0 };
let feed = empty;
const listeners = new Set<() => void>();
// The last bell's router, for a click on a browser notification.
let go = (href: string) => window.location.assign(href);

// The count in the tab's title, so it shows among the other tabs.
const retitle = () => {
  const count = feed.requests.length + feed.notices.length;
  const title = `${count ? `(${count}) ` : ""}${document.title.replace(/^\(\d+\) /, "")}`;
  if (document.title !== title) document.title = title;
};
let watching = false;

const update = (next: Partial<Feed>) => {
  feed = { ...feed, ...next };
  retitle();
  listeners.forEach((listener) => listener());
};

// What this page has seen, for a browser that keeps nothing: each request is still announced once.
let seenKeys: string[] | null = null;

async function read() {
  const next = await reviewRequests().catch(() => null);
  if (!next || !listeners.size) return;
  const before = shown() ?? seenKeys;
  const all = [
    ...next.requests.map((item) => ({
      key: item.pull,
      pull: item.pull,
      title: `${item.author} asks for your review`,
      body: item.title,
      pop: item.pop,
    })),
    ...next.notices.map((item) => ({
      key: `notice-${item.id}-${item.at}`,
      pull: item.pull,
      title: item.text,
      body: item.title,
      pop: true,
    })),
  ];
  seenKeys = all.map((item) => item.key);
  try {
    localStorage.setItem(SHOWN, JSON.stringify(seenKeys));
  } catch {}
  // The first look in a browser only learns what is there: old news stays quiet.
  const fresh = before === null ? [] : all.filter((item) => item.pop && !before.includes(item.key));
  update({ requests: next.requests, notices: next.notices, fresh: feed.fresh + (fresh.length ? 1 : 0) });
  if (!fresh.length) return;
  chime();
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  for (const item of fresh) {
    const note = new Notification(item.title, { body: item.body, tag: item.key });
    note.onclick = () => {
      window.focus();
      go(pullPage(item.pull));
    };
  }
}

let timer: ReturnType<typeof setInterval> | undefined;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  if (!watching) {
    watching = true;
    // Next writes the title again as a page streams in, so the count goes back on after it.
    new MutationObserver(retitle).observe(document.head, { subtree: true, childList: true, characterData: true });
  }
  if (!timer) {
    void read();
    timer = setInterval(read, 30_000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    clearInterval(timer);
    timer = undefined;
  };
};

// The bell in the header of a page: new requests for your review, each one press away from a review.
function Requests() {
  const router = useRouter();
  const { requests, notices, fresh } = useSyncExternalStore(subscribe, () => feed, () => empty);
  const [open, setOpen] = useState(false);
  // Opened by news, not by you: focus stays where you type.
  const [byNews, setByNews] = useState(false);
  const bell = useRef<HTMLButtonElement>(null);
  // News from before this bell was drawn, as on the page you came from, does not open it.
  const seen = useRef(feed.fresh);
  const [asked, setAsked] = useState<Request | null>(null);
  // The request whose Approve was pressed once. A second press sends it.
  const [sure, setSure] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  // Unknown until the page runs in a browser, and "unsupported" where it has no notifications.
  const [permission, setPermission] = useState("");

  useEffect(() => {
    // After the first paint, so the server and the browser draw the same page first.
    queueMicrotask(() => setPermission("Notification" in window ? Notification.permission : "unsupported"));
    go = (href) => router.push(href);
  }, [router]);

  // Something new opens the bell on screen, with its actions ready. The other one is scrolled away.
  useEffect(() => {
    if (fresh <= seen.current) return;
    seen.current = fresh;
    const box = bell.current?.getBoundingClientRect();
    if (box && box.bottom > 0 && box.top < innerHeight)
      queueMicrotask(() => {
        setByNews(true);
        setOpen(true);
      });
  }, [fresh]);

  const drop = (request: Request) => {
    update({ requests: feed.requests.filter((item) => item.pull !== request.pull) });
    void dismissRequest(request.pull).catch(() => {});
  };

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setByNews(false);
          setOpen(next);
        }}
      >
        <PopoverTrigger
          ref={bell}
          aria-label={`Review requests and notices, ${requests.length + notices.length} new`}
          data-variant="bell"
          className="relative"
        >
          <BellIcon aria-hidden="true" className="size-4" />
          {requests.length + notices.length > 0 && (
            <span className="absolute -top-1 -right-1 rounded-full bg-lilac px-1.5 text-xs text-ink-950 tabular-nums">
              {requests.length + notices.length}
            </span>
          )}
        </PopoverTrigger>
        <PopoverContent
          data-variant="requests"
          initialFocus={byNews ? "none" : undefined}
          finalFocus={byNews ? "none" : undefined}
          className="flex flex-col gap-4"
        >
          <span className="flex items-center justify-between gap-4">
            <PopoverTitle>Review requests</PopoverTitle>
            {requests.length + notices.length > 1 && (
              <Button
                data-variant="quiet"
                onClick={async () => {
                  const failed = await dismissAll(
                    requests.map((request) => request.pull),
                    notices.map((notice) => notice.id),
                  ).then(
                    () => false,
                    () => true,
                  );
                  setProblem(failed ? "The app did not answer. Nothing was dismissed." : "");
                  if (failed) return;
                  update({ requests: [], notices: [] });
                }}
              >
                Dismiss all
              </Button>
            )}
          </span>
          {requests.length === 0 && notices.length === 0 && (
            <PopoverDescription>Nobody is waiting for your review. New requests show up here.</PopoverDescription>
          )}
          {requests.map((request) => (
            <article key={request.pull} className="flex flex-col gap-2 border-t border-border pt-4">
              <Link href={pullPage(request.pull)} className="truncate font-medium hover:underline">
                {request.title}
              </Link>
              <span className="truncate text-sm text-muted-foreground">
                {request.author} · {request.pull}
              </span>
              <p className="flex flex-wrap items-center gap-2">
                {request.queued && !request.session ? (
                  <Link href={pullPage(request.pull)} className="flex items-center gap-2 px-2 text-sm">
                    <AgentMark state="queued" />
                    Queued
                  </Link>
                ) : request.session ? (
                  <Link href={pullPage(request.pull)} className="flex items-center gap-2 px-2 text-sm">
                    <AgentMark
                      state={
                        request.session.asks
                          ? "asking"
                          : request.session.busy
                            ? "working"
                            : request.session.background
                              ? "background"
                              : "waiting"
                      }
                    />
                    {request.session.asks
                      ? "Agent asks you"
                      : request.session.busy
                        ? "Agent at work"
                        : request.session.background
                          ? "Agent waits on a run"
                          : "Agent waits for you"}
                  </Link>
                ) : (
                  <Button data-variant="primary" onClick={() => setAsked(request)}>
                    Review with agent
                  </Button>
                )}
                <Button
                  disabled={busy}
                  onClick={async () => {
                    if (sure !== request.pull) return setSure(request.pull);
                    setBusy(true);
                    const failed = await approveRequest(target(request)).catch(() => ({
                      error: "The app did not answer.",
                    }));
                    setBusy(false);
                    setSure("");
                    setProblem(failed?.error ?? "");
                    if (!failed?.error) update({ requests: feed.requests.filter((item) => item.pull !== request.pull) });
                  }}
                >
                  {sure === request.pull ? "Approve without reading?" : "Approve"}
                </Button>
                <Button data-variant="quiet" onClick={() => drop(request)}>
                  Dismiss
                </Button>
              </p>
            </article>
          ))}
          {notices.map((notice) => (
            <article key={notice.id} className="flex items-start gap-3 border-t border-border pt-4">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm text-muted-foreground">{notice.text}</span>
                <Link href={pullPage(notice.pull)} className="truncate font-medium hover:underline">
                  {notice.title}
                </Link>
              </span>
              <Button
                data-variant="quiet"
                onClick={() => {
                  update({ notices: feed.notices.filter((item) => item.id !== notice.id) });
                  void dismissNotice(notice.id).catch(() => {});
                }}
              >
                Dismiss
              </Button>
            </article>
          ))}
          {problem && (
            <p role="alert" className="text-sm text-coral">
              {problem}
            </p>
          )}
          {permission === "default" && (
            <p className="flex items-center justify-between gap-3 border-t border-border pt-4 text-sm text-muted-foreground">
              Also notify me in this browser.
              <Button onClick={async () => setPermission(await Notification.requestPermission())}>Turn on</Button>
            </p>
          )}
        </PopoverContent>
      </Popover>
      <Dialog open={asked !== null} onOpenChange={(open) => !open && setAsked(null)}>
        <DialogBackdrop />
        <DialogContent data-variant="review">
          <DialogTitle className="sr-only">Review with an agent</DialogTitle>
          {asked && (
            <Start
              pulls={[target(asked)]}
              onStarted={() => {
                drop(asked);
                router.push(pullPage(asked.pull));
                setAsked(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export { Requests };
