"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";
import { live } from "@/app/actions";
import { pullPage, pullShort } from "@/lib/agents";
import { NavLink, useOrg } from "./home-link";
import { AgentMark, Swatch } from "./swatch";

type Data = Awaited<ReturnType<typeof live>>;
type Kind = "reviews" | "mine" | "sessions" | "scans";
const kinds: Kind[] = ["reviews", "mine", "sessions", "scans"];
// The most one page lists under itself. A sidebar too short for that lists fewer.
const MOST = 8;
// A row is about 48px tall. Rows come back only when there is clearly room, so the count does not flicker.
const ROW = 44;
const SPARE = 96;

const Live = createContext<{ data: Data | null; shown: Record<Kind, number> }>({
  data: null,
  shown: { reviews: 0, mine: 0, sessions: 0, scans: 0 },
});

const age = (from: string, now: number) => {
  const hours = Math.floor((now - new Date(from).getTime()) / 3600e3);
  return hours < 1 ? "now" : hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
};

// The navigation of the sidebar, which also keeps what the pages list under themselves: the reviews you
// owe and the agent runs in progress. It reads them every ten seconds, from this machine only.
// Reviews and your own pull requests are of the organization you are in.
function LiveNav({ children, ...props }: { children: ReactNode; "aria-label": string }) {
  const [all, setData] = useState<Data | null>(null);
  const org = useOrg()?.toLowerCase();
  const inOrg = (row: { pull: string }) => !org || row.pull.toLowerCase().startsWith(`${org}/`);
  const data = all && { ...all, reviews: all.reviews.filter(inOrg), mine: all.mine.filter(inOrg) };
  // How many rows are left out because the sidebar is too short for all of them.
  const [cut, setCut] = useState(0);
  const nav = useRef<HTMLElement>(null);
  const inner = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    const read = () =>
      void live().then(
        (next) => alive && setData(next),
        () => {},
      );
    read();
    const timer = setInterval(read, 10_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const fit = () => {
      if (!nav.current || !inner.current) return;
      const spare = nav.current.clientHeight - inner.current.offsetHeight;
      if (spare < 0) setCut((now) => now + Math.ceil(-spare / ROW));
      else if (spare >= SPARE) setCut((now) => Math.max(0, now - Math.floor((spare - SPARE / 2) / (ROW + 12))));
    };
    const watch = new ResizeObserver(fit);
    watch.observe(nav.current!);
    watch.observe(inner.current!);
    return () => watch.disconnect();
  }, []);

  const want = (kind: Kind) => Math.min(MOST, data?.[kind].length ?? 0);
  const shown = { reviews: 0, mine: 0, sessions: 0, scans: 0 };
  // The rows that fit go round the pages in turn, so a long list of reviews does not hide a running agent.
  for (let room = kinds.reduce((sum, kind) => sum + want(kind), 0) - cut, gave = true; room > 0 && gave;) {
    gave = false;
    for (const kind of kinds)
      if (room > 0 && shown[kind] < want(kind)) {
        shown[kind]++;
        room--;
        gave = true;
      }
  }

  return (
    <nav ref={nav} className="flex-1 overflow-y-auto" {...props}>
      <div ref={inner} className="flex flex-col gap-1">
        <Live value={{ data, shown }}>{children}</Live>
      </div>
    </nav>
  );
}

// How many a page has, beside its name.
function LiveCount({ kind }: { kind: Kind }) {
  const count = use(Live).data?.[kind].length;
  if (!count) return null;
  return (
    <span className="ml-auto rounded-full bg-raised px-2 text-xs font-medium text-foreground tabular-nums group-data-collapsed/sidebar:hidden">
      {count}
    </span>
  );
}

const more: Record<Kind, string> = { reviews: "/", mine: "/?show=mine", sessions: "/sessions", scans: "/findings" };

// Where one of your own pull requests stands, in the words and color of what you do next.
function standing(row: Data["mine"][number]): [string, string] {
  if (row.ready) return ["Ready to merge", "bg-mint"];
  if (row.conflict) return ["Merge conflict", "bg-coral"];
  if (row.checks === "failing") return ["Checks failing", "bg-coral"];
  if (row.verdict === "changes") return ["Changes requested", "bg-amber"];
  if (row.unresolved) return [`${row.unresolved} open thread${row.unresolved > 1 ? "s" : ""}`, "bg-amber"];
  if (row.verdict === "approved") return [row.checks === "pending" ? "Approved, checks running" : "Approved", "bg-mint"];
  if (row.verdict === "draft") return ["Draft", "bg-sun"];
  return ["Waiting for review", "bg-lilac"];
}

// What a page lists under itself. Past what fits, one line leads to the page with all of them.
function LiveList({ kind }: { kind: Kind }) {
  const { data, shown } = use(Live);
  const path = usePathname();
  const all = data?.[kind] ?? [];
  if (!all.length || !data) return null;
  const rows: { key: string; to: string; title: string; note: string; state: string; swatch?: string }[] =
    kind === "reviews"
      ? data.reviews.map((row) => ({
          key: row.pull,
          to: pullPage(row.pull),
          title: row.title,
          note: `${pullShort(row.pull)} · ${row.author} · ${age(row.at, data.now)}`,
          state: row.agent,
        }))
      : kind === "mine"
        ? data.mine.map((row) => {
            const [text, swatch] = standing(row);
            return {
              key: row.pull,
              to: pullPage(row.pull),
              title: row.title,
              note: `${text} · ${pullShort(row.pull)}`,
              state: "",
              swatch,
            };
          })
        : kind === "sessions"
        ? data.sessions.map((row) => {
            const extra = row.also?.length ? ` + ${row.also.length} more` : "";
            const stateText = row.asks
              ? "Asks you a question"
              : row.busy
                ? "Agent is working"
                : row.background
                  ? `Waits on ${row.background === 1 ? "a run" : `${row.background} runs`}`
                  : row.sent
                    ? "Review sent"
                    : "Waits for you";
            return {
              key: row.pull,
              to: pullPage(row.pull),
              title: row.title ?? `Reviewing ${pullShort(row.pull)}${extra}`,
              note: `${stateText}${row.title ? ` · ${pullShort(row.pull)}${extra}` : ""}`,
              state: row.asks
                ? "asking"
                : row.busy
                  ? "working"
                  : row.background
                    ? "background"
                    : row.sent
                      ? "sent"
                      : "waiting",
            };
          })
        : data.scans.map((row) => ({
            key: `${row.kind}-${row.id}`,
            to: `/findings/${row.kind}s/${row.id}`,
            title: `${row.busy ? (row.kind === "scan" ? "Scanning" : "Repairing") : row.kind === "scan" ? "Scan of" : "Repair of"} ${row.repository.slice(row.repository.indexOf("/") + 1)}`,
            note: row.note || (row.kind === "scan" ? "Looking for bugs" : "Fixing findings"),
            state: row.busy ? "working" : "waiting",
          }));

  return (
    <ul className="mb-1 ml-5.5 flex flex-col border-l border-border-strong pl-2.5 group-data-collapsed/sidebar:hidden">
      {kind === "mine" && <li className="px-2.5 pt-2 pb-1 text-xs text-subtle-foreground">Your pull requests</li>}
      {rows.slice(0, shown[kind]).map((row) => (
        <li key={row.key}>
          <Link
            href={row.to}
            aria-current={path === row.to ? "page" : undefined}
            className="flex flex-col rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-surface hover:text-foreground aria-[current=page]:bg-raised aria-[current=page]:text-foreground"
          >
            <span className="flex items-center gap-1.5">
              {row.swatch ? <Swatch className={row.swatch} /> : <AgentMark state={row.state} />}
              <span className="truncate">{row.title}</span>
            </span>
            <span className="truncate text-xs text-subtle-foreground">{row.note}</span>
          </Link>
        </li>
      ))}
      {all.length > shown[kind] && (
        <li>
          <NavLink to={more[kind]} className="block rounded-lg px-2.5 py-1.5 text-sm text-lilac hover:bg-surface">
            Show all {all.length}
          </NavLink>
        </li>
      )}
    </ul>
  );
}

export { LiveCount, LiveList, LiveNav };
export type { Kind };
