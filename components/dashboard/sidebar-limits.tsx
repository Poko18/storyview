"use client";

import { Button } from "@ui-sdk/react/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { ChevronRightIcon, RefreshCwIcon, RotateCcwIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { askAgyLimits, askCodexLimits, askLimits, usageLimits } from "@/app/actions";
import type { Limit } from "@/lib/usage";
import { providers, type Provider } from "./providers";
import { ProviderMark } from "./swatch";

type Snapshot = Awaited<ReturnType<typeof usageLimits>>;

const labels: Record<string, string> = {
  five_hour: "Session (5h)",
  seven_day: "Weekly",
  weekly: "Weekly",
  monthly: "Monthly",
  "gemini-5h": "Session · Gemini",
  "gemini-weekly": "Weekly · Gemini",
  "3p-5h": "Session · Claude/GPT",
  "3p-weekly": "Weekly · Claude/GPT",
};

const order = Object.keys(labels);
const ordered = (rows: Limit[]) =>
  rows.toSorted((a, b) => {
    const ai = order.indexOf(a.window);
    const bi = order.indexOf(b.window);
    if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    return a.window.localeCompare(b.window);
  });

const shortName = (window: string) =>
  labels[window] ??
  window
    .replace(/^seven_day_/, "Weekly · ")
    .replace(/_/g, " ")
    .replace(/^./, (first) => first.toUpperCase());

const resetIn = (ms: number) => {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest ? `${hours}h ${rest}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest ? `${days}d ${rest}h` : `${days}d`;
};

const tone = (used: number) => (used >= 0.9 ? "text-coral" : used >= 0.7 ? "text-amber" : "text-ink-200");

const main: Partial<Record<Provider, string[]>> = {
  claude: ["five_hour", "seven_day"],
  antigravity: ["gemini-5h", "gemini-weekly"],
};

// One ring per window the account has, at most two: the session outside, the week inside.
function rings(provider: Provider, rows: Limit[], now: number) {
  const picked = main[provider]?.flatMap((window) => rows.filter((row) => row.window === window)) ?? ordered(rows);
  const used = picked.slice(0, 2).map((row) => (row.resets > 0 && row.resets * 1000 < now ? 0 : row.used));
  return used.length ? used : [0];
}

// A reading older than this is asked again when its popover opens.
const STALE = 10 * 60_000;

function Arc({ r, used }: { r: number; used: number }) {
  const c = 2 * Math.PI * r;
  return (
    <>
      <circle cx={20} cy={20} r={r} fill="none" stroke="currentColor" strokeWidth={2.2} className="text-ink-700" />
      {used > 0 && (
        <circle
          cx={20}
          cy={20}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(used, 1))}
          transform="rotate(-90 20 20)"
          className={tone(used)}
        />
      )}
    </>
  );
}

const checks: Record<Provider, () => Promise<{ error: string } | undefined>> = {
  claude: askLimits,
  antigravity: askAgyLimits,
  codex: askCodexLimits,
};

function ProviderRing({
  provider,
  rows,
  now,
  onRefresh,
}: {
  provider: Provider;
  rows: Limit[];
  now: number;
  onRefresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { name, tool } = providers[provider];
  const heading = provider === "claude" ? tool : name;
  const items = ordered(rows);
  const checked = Math.max(0, ...rows.map((row) => Date.parse(row.at) || 0));

  const refresh = async () => {
    setBusy(true);
    const failed = await checks[provider]().catch(() => ({ error: "The app did not answer." }));
    setError(failed?.error ?? "");
    await onRefresh();
    setBusy(false);
  };

  return (
    <Popover onOpenChange={(open) => open && !busy && now - checked > STALE && void refresh()}>
      <PopoverTrigger data-variant="ring" aria-label={`${heading} subscription limits`} title={`${heading} limits`}>
        <svg aria-hidden="true" viewBox="0 0 40 40" className="size-8">
          {rings(provider, rows, now).map((used, index) => (
            <Arc key={index} r={index ? 12.5 : 17} used={used} />
          ))}
        </svg>
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <ProviderMark provider={provider} className="size-3.5" />
        </span>
      </PopoverTrigger>
      <PopoverContent data-variant="limits" side="right" align="end" sideOffset={10}>
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <span className="flex items-center gap-2">
            <ProviderMark provider={provider} className="size-4" />
            <PopoverTitle>{heading}</PopoverTitle>
          </span>
          <Button
            data-variant="quiet"
            disabled={busy}
            aria-label={`Refresh ${heading} limits`}
            onClick={refresh}
          >
            <RefreshCwIcon aria-hidden="true" className={`size-3.5 ${busy ? "animate-spin" : ""}`} />
          </Button>
        </div>
        <div className="flex flex-col gap-3 px-4 py-3.5">
          {error && (
            <p role="alert" className="text-xs text-coral">
              {error}
            </p>
          )}
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">Not checked yet. Press refresh to ask {tool}.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {items.map((row) => {
                const over = row.resets > 0 && row.resets * 1000 < now;
                const pct = over ? 0 : Math.round(row.used * 100);
                return (
                  <li key={row.window} className="flex items-center gap-3 text-sm">
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{shortName(row.window)}</span>
                    <Progress
                      data-variant="meter"
                      value={pct}
                      aria-label={shortName(row.window)}
                      className={tone(over ? 0 : row.used)}
                    >
                      <ProgressTrack>
                        <ProgressIndicator />
                      </ProgressTrack>
                    </Progress>
                    <span className="w-10 shrink-0 text-right tabular-nums">{pct}%</span>
                    <span className="flex w-20 shrink-0 items-center justify-end gap-1 whitespace-nowrap text-xs text-subtle-foreground tabular-nums">
                      {!over && row.resets > 0 && (
                        <>
                          <RotateCcwIcon aria-hidden="true" className="size-3 shrink-0" />
                          {resetIn(row.resets * 1000 - now)}
                        </>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <Link
          href="/usage"
          className="flex items-center justify-between border-t border-border px-4 py-2.5 text-sm text-muted-foreground hover:bg-ink-800 hover:text-foreground"
        >
          <span>Usage &amp; limits</span>
          <ChevronRightIcon aria-hidden="true" className="size-4" />
        </Link>
      </PopoverContent>
    </Popover>
  );
}

// Compact subscription limit rings in the sidebar, expanding into a popover per provider.
function SidebarLimits() {
  const [data, setData] = useState<Snapshot | null>(null);

  const load = async () => {
    const next = await usageLimits().catch(() => null);
    if (next) setData(next);
  };

  useEffect(() => {
    let alive = true;
    const read = () => void usageLimits().then((next) => alive && setData(next), () => {});
    read();
    const timer = setInterval(read, 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const now = data?.now ?? 0;
  const visible = data?.providers ?? [];
  if (!visible.length) return null;

  return (
    <section
      aria-label="Subscription limits"
      className="border-b border-border pb-3 group-data-collapsed/sidebar:flex group-data-collapsed/sidebar:flex-col group-data-collapsed/sidebar:items-center group-data-collapsed/sidebar:gap-1.5"
    >
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-surface py-1.5 pr-2 pl-3 group-data-collapsed/sidebar:contents">
        <div className="flex min-w-0 flex-col group-data-collapsed/sidebar:hidden">
          <span className="text-xs font-medium tracking-widest text-subtle-foreground uppercase">Limits</span>
          <span className="text-xs text-muted-foreground">
            {visible.length === 1 ? "1 agent" : `${visible.length} agents`}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1 group-data-collapsed/sidebar:flex-col group-data-collapsed/sidebar:gap-1.5">
          {visible.map((provider) => (
            <ProviderRing
              key={provider}
              provider={provider}
              rows={data?.[provider] ?? []}
              now={now}
              onRefresh={load}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

export { SidebarLimits };
