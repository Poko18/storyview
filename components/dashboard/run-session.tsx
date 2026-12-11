"use client";

import { Button } from "@ui-sdk/react/button";
import { SparklesIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { closeRun, goOnRun, runStatus } from "@/app/actions";
import { Terminal } from "@/components/review/terminal";
import { repairTarget, scanTarget } from "@/lib/agents";

type Status = Awaited<ReturnType<typeof runStatus>>;

const words = {
  scan: {
    working: "The agent is scanning",
    live: "This is Claude Code itself, in the worktree of the scan, with reading tools only. Type to ask it more. It goes on when you leave this page.",
    resumable:
      "The session and its worktree stay until you remove the scan. Continue it to ask the agent about what it found.",
    none: "This scan has no session or its worktree is gone. A new scan keeps both.",
  },
  repair: {
    working: "The agent is repairing",
    live: "This is Claude Code itself, in the worktree of the repair, in auto mode: it can change files and commit, not push. Type to ask it for more. It goes on when you leave this page.",
    resumable:
      "The session, its worktree and its branch stay until you remove the repair. Continue it to ask the agent for more.",
    none: "This repair has no session yet, or its worktree is gone.",
  },
};

// The agent session of a scan or a repair: what it does while it works, and Claude Code itself once you
// continue it.
function RunSession({ kind, id }: { kind: "scan" | "repair"; id: number }) {
  const router = useRouter();
  const [state, setState] = useState<Status | null>(null);
  const [error, setError] = useState("");
  // Whether it worked at the last look: when it stops, the page has what it did.
  const working = useRef(false);
  const take = (next: Status | null) => {
    if (!next) return;
    if (working.current && !next.working) router.refresh();
    working.current = next.working;
    setState((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
  };
  const changed = useEffectEvent(take);
  useEffect(() => {
    const read = () => void runStatus(kind, id).then(changed, () => {});
    const first = setTimeout(read, 0);
    const timer = setInterval(read, 3000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [kind, id]);
  const act = async (action: (kind: "scan" | "repair", id: number) => Promise<{ error: string } | void>) => {
    setError((await action(kind, id).catch(() => ({ error: "The app did not answer." })))?.error ?? "");
    take(await runStatus(kind, id).catch(() => null));
  };

  return (
    <section aria-label="Agent session" aria-busy={state?.working} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex items-center gap-2 font-medium">
          <SparklesIcon aria-hidden="true" className="size-4 text-lilac" />
          {state?.working
            ? words[kind].working
            : state?.live
              ? "The agent waits for you"
              : state?.resumable
                ? "The session has ended"
                : "No session to open"}
        </p>
        <span className="ml-auto flex gap-3">
          {state?.live && <Button onClick={() => act(closeRun)}>End session</Button>}
          {state?.resumable && (
            <Button data-variant="primary" onClick={() => act(goOnRun)}>
              Continue session
            </Button>
          )}
        </span>
      </div>
      <p className="text-sm text-subtle-foreground">
        {state?.working
          ? "What the agent reads and says shows here as it goes."
          : state?.live
            ? words[kind].live
            : state?.resumable
              ? words[kind].resumable
              : words[kind].none}
      </p>
      {error && (
        <p role="alert" className="text-sm text-coral">
          {error}
        </p>
      )}
      <Terminal pull={(kind === "repair" ? repairTarget : scanTarget)(id)} live={Boolean(state?.live)} />
    </section>
  );
}

export { RunSession };
