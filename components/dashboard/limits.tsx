"use client";

import { Button } from "@ui-sdk/react/button";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { RefreshCwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Limit } from "@/lib/usage";
import { providers, type Provider } from "./providers";

const names: Record<string, string> = {
  five_hour: "5-hour window",
  seven_day: "Week, all models",
  "gemini-5h": "Gemini · 5-hour window",
  "gemini-weekly": "Gemini · Week",
  "3p-5h": "Claude & GPT · 5-hour window",
  "3p-weekly": "Claude & GPT · Week",
};
const name = (window: string) =>
  names[window] ??
  window
    .replace(/^seven_day_/, "Week, ")
    .replace(/_/g, " ")
    .replace(/^./, (first) => first.toUpperCase());
const when = (time: number | string) =>
  new Date(time).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

type Answer = Promise<{ error: string } | undefined>;

// How much of a provider's subscription is used, as its tool last reported it. `check` asks the tool again.
function Limits({
  provider,
  rows,
  now,
  check,
}: {
  provider: Provider;
  rows: Limit[];
  now: number;
  check: () => Answer;
}) {
  const { name: brand, tool, color, mark } = providers[provider];
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  return (
    <section
      aria-label={`${brand} subscription limits`}
      className="flex flex-col gap-5 rounded-3xl border border-border bg-surface p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 font-medium">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className={`size-5 ${color}`}>
            <path d={mark} />
          </svg>
          {brand} subscription limits
        </h2>
        <Button
          disabled={busy}
          title={
            provider === "claude"
              ? `Asks ${tool} one word, which is how it reports the limits`
              : `Checks ${tool} quota usage`
          }
          onClick={async () => {
            setBusy(true);
            const failed = await check().catch(() => ({ error: "The app did not answer." }));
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
          Not known yet. Press Check now to ask {tool}.
        </p>
      )}
      <ul className="flex flex-wrap gap-6">
        {rows.map((row) => {
          const over = row.resets > 0 && row.resets * 1000 < now;
          const used = Math.round(row.used * 100);
          return (
            <li key={row.window} className="min-w-80 flex-1">
              <Progress
                data-variant="meter"
                value={over ? 0 : used}
                aria-label={name(row.window)}
                className={`flex flex-col gap-2 ${used >= 90 ? "text-coral" : used >= 70 ? "text-amber" : "text-mint"}`}
              >
                <span className="flex flex-wrap items-baseline justify-between gap-2 text-foreground">
                  {name(row.window)}
                  <span className="text-2xl">{over ? "Reset" : `${used}% used`}</span>
                </span>
                <ProgressTrack>
                  <ProgressIndicator />
                </ProgressTrack>
                <span className="text-sm text-subtle-foreground">
                  {over
                    ? "The window has reset since the last report."
                    : row.resets > 0
                      ? `${100 - used}% left, resets ${when(row.resets * 1000)}.`
                      : `${100 - used}% left.`}{" "}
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
