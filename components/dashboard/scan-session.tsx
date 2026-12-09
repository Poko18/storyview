"use client";

import { Button } from "@ui-sdk/react/button";
import { SparklesIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { closeScan, goOnScan, scanStatus } from "@/app/actions";
import { Terminal } from "@/components/review/terminal";
import { scanTarget } from "@/lib/agents";

type Status = Awaited<ReturnType<typeof scanStatus>>;

// The agent session of a scan: what it does while it scans, and Claude Code itself once you continue it.
function ScanSession({ id }: { id: number }) {
  const router = useRouter();
  const [state, setState] = useState<Status | null>(null);
  const [error, setError] = useState("");
  // Whether the scan ran at the last look: when it stops, the page has its findings.
  const scanning = useRef(false);
  const take = (next: Status | null) => {
    if (!next) return;
    if (scanning.current && !next.scanning) router.refresh();
    scanning.current = next.scanning;
    setState(next);
  };
  const changed = useEffectEvent(take);
  useEffect(() => {
    const read = () => void scanStatus(id).then(changed, () => {});
    const first = setTimeout(read, 0);
    const timer = setInterval(read, 3000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [id]);
  const act = async (action: (id: number) => Promise<{ error: string } | void>) => {
    setError((await action(id).catch(() => ({ error: "The app did not answer." })))?.error ?? "");
    take(await scanStatus(id).catch(() => null));
  };

  return (
    <section aria-label="Agent session" aria-busy={state?.scanning} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex items-center gap-2 font-medium">
          <SparklesIcon aria-hidden="true" className="size-4 text-lilac" />
          {state?.scanning
            ? "The agent is scanning"
            : state?.live
              ? "The agent waits for you"
              : state?.resumable
                ? "The session has ended"
                : "No session to open"}
        </p>
        <span className="ml-auto flex gap-3">
          {state?.live && <Button onClick={() => act(closeScan)}>End session</Button>}
          {state?.resumable && (
            <Button data-variant="primary" onClick={() => act(goOnScan)}>
              Continue session
            </Button>
          )}
        </span>
      </div>
      <p className="text-sm text-subtle-foreground">
        {state?.scanning
          ? "What the agent reads and says shows here as it goes."
          : state?.live
            ? "This is Claude Code itself, in the worktree of the scan, with reading tools only. Type to ask it more. It goes on when you leave this page."
            : state?.resumable
              ? "The session and its worktree stay until you remove the scan. Continue it to ask the agent about what it found."
              : "This scan has no session or its worktree is gone. A new scan keeps both."}
      </p>
      {error && (
        <p role="alert" className="text-sm text-coral">
          {error}
        </p>
      )}
      <Terminal pull={scanTarget(id)} live={Boolean(state?.live)} />
    </section>
  );
}

export { ScanSession };
