"use client";

import { Button } from "@ui-sdk/react/button";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { BellIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { approveRequest, dismissAll, dismissNotice, dismissRequest, reviewRequests } from "@/app/actions";
import { Start } from "@/components/review/start";

type Request = Awaited<ReturnType<typeof reviewRequests>>["requests"][number];
type Notice = Awaited<ReturnType<typeof reviewRequests>>["notices"][number];

const target = (request: Request) => {
  const [, owner, repository, number] = request.pull.match(/^(.+)\/(.+)#(\d+)$/)!;
  return { owner, repository, number: Number(number) };
};
const page = (request: { pull: string }) => `/pulls/${request.pull.replace("#", "/")}`;

// Which requests and notices this browser has already shown a notification for.
const SHOWN = "storyview-notified";
const shown = () => {
  try {
    const kept = localStorage.getItem(SHOWN);
    return kept === null ? null : (JSON.parse(kept) as string[]);
  } catch {
    return [];
  }
};

// The bell in the header of a page: new requests for your review, each one press away from a review.
function Requests() {
  const router = useRouter();
  const [requests, setRequests] = useState<Request[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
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
    let live = true;
    const read = async () => {
      const next = await reviewRequests().catch(() => null);
      if (!live || !next) return;
      setRequests(next.requests);
      setNotices(next.notices);
      const before = shown();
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
      try {
        localStorage.setItem(SHOWN, JSON.stringify(all.map((item) => item.key)));
      } catch {}
      // The first look in a browser, or one that may not notify, only learns what is there: old news stays quiet.
      if (before === null || !("Notification" in window) || Notification.permission !== "granted") return;
      for (const item of all.filter((item) => item.pop && !before.includes(item.key))) {
        const note = new Notification(item.title, { body: item.body, tag: item.key });
        note.onclick = () => {
          window.focus();
          router.push(page(item));
        };
      }
    };
    void read();
    const timer = setInterval(read, 30_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [router]);

  const drop = (request: Request) => {
    setRequests((now) => now.filter((item) => item.pull !== request.pull));
    void dismissRequest(request.pull).catch(() => {});
  };

  return (
    <>
      <Popover>
        <PopoverTrigger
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
        <PopoverContent data-variant="requests" className="flex flex-col gap-4">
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
                  setRequests([]);
                  setNotices([]);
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
              <Link href={page(request)} className="truncate font-medium hover:underline">
                {request.title}
              </Link>
              <span className="truncate text-sm text-muted-foreground">
                {request.author} · {request.pull}
              </span>
              <p className="flex flex-wrap items-center gap-2">
                <Button data-variant="primary" onClick={() => setAsked(request)}>
                  Review with agent
                </Button>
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
                    if (!failed?.error) setRequests((now) => now.filter((item) => item.pull !== request.pull));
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
                <Link href={page(notice)} className="truncate font-medium hover:underline">
                  {notice.title}
                </Link>
              </span>
              <Button
                data-variant="quiet"
                onClick={() => {
                  setNotices((now) => now.filter((item) => item.id !== notice.id));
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
                router.push(page(asked));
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
