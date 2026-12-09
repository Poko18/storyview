"use client";

import { Button } from "@ui-sdk/react/button";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { RefreshCwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askLimits } from "@/app/actions";
import type { Limit } from "@/lib/usage";

const names: Record<string, string> = { five_hour: "5-hour window", seven_day: "Week, all models" };
const name = (window: string) =>
  names[window] ??
  window
    .replace(/^seven_day_/, "Week, ")
    .replace(/_/g, " ")
    .replace(/^./, (first) => first.toUpperCase());
const when = (time: number | string) =>
  new Date(time).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// How much of the Claude subscription is used, as Claude Code last reported it.
function Limits({ rows, now }: { rows: Limit[]; now: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  return (
    <section
      aria-label="Subscription limits"
      className="flex flex-col gap-5 rounded-3xl border border-border bg-surface p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-medium">Subscription limits</h2>
        <Button
          disabled={busy}
          title="Asks Claude Code one word with Haiku, which is how it reports the limits"
          onClick={async () => {
            setBusy(true);
            const failed = await askLimits().catch(() => ({ error: "The app did not answer." }));
            setProblem(failed?.error ?? "");
            setBusy(false);
            router.refresh();
          }}
        >
          <RefreshCwIcon aria-hidden="true" className={`size-4 ${busy ? "animate-spin" : ""}`} />
          Check now
        </Button>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-coral">
          {problem}
        </p>
      )}
      {rows.length === 0 && (
        <p className="text-muted-foreground">
          Not known yet. Claude Code reports it with every scan, or press Check now.
        </p>
      )}
      <ul className="grid gap-6 @3xl:grid-cols-2">
        {rows.map((row) => {
          const over = row.resets * 1000 < now;
          const used = Math.round(row.used * 100);
          return (
            <li key={row.window}>
              <Progress
                value={over ? 0 : used}
                aria-label={name(row.window)}
                className={`flex flex-col gap-2 ${used >= 90 ? "text-coral" : used >= 70 ? "text-amber" : "text-mint"}`}
              >
                <span className="flex flex-wrap items-baseline justify-between gap-2 text-foreground">
                  {name(row.window)}
                  <span className="text-2xl">{over ? "Reset" : `${100 - used}% left`}</span>
                </span>
                <ProgressTrack>
                  <ProgressIndicator />
                </ProgressTrack>
                <span className="text-sm text-subtle-foreground">
                  {over
                    ? "The window has reset since the last report."
                    : `${used}% used, resets ${when(row.resets * 1000)}.`}{" "}
                  Reported {when(row.at)}.
                </span>
              </Progress>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export { Limits };
