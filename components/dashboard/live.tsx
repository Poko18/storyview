"use client";

import { LoaderCircleIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";
import { live } from "@/app/actions";
import { verdicts } from "./data";
import { Swatch } from "./swatch";

type Data = Awaited<ReturnType<typeof live>>;
type Kind = "reviews" | "sessions" | "scans";
const kinds: Kind[] = ["reviews", "sessions", "scans"];
// The most one page lists under itself. A sidebar too short for that lists fewer.
const MOST = 8;
// A row is about 48px tall. Rows come back only when there is clearly room, so the count does not flicker.
const ROW = 44;
const SPARE = 96;

const Live = createContext<{ data: Data | null; shown: Record<Kind, number> }>({
  data: null,
  shown: { reviews: 0, sessions: 0, scans: 0 },
});

const age = (from: string, now: number) => {
  const hours = Math.floor((now - new Date(from).getTime()) / 3600e3);
  return hours < 1 ? "now" : hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
};
// "owner/name#1" as the short name and as the address of its page.
const short = (pull: string) => pull.slice(pull.indexOf("/") + 1).replace("#", " #");
const page = (pull: string) => `/pulls/${pull.replace("#", "/")}`;

// The navigation of the sidebar, which also keeps what the pages list under themselves: the reviews you
// owe and the agent runs in progress. It reads them every ten seconds, from this machine only.
function LiveNav({ children, ...props }: { children: ReactNode; "aria-label": string }) {
  const [data, setData] = useState<Data | null>(null);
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
  const shown = { reviews: 0, sessions: 0, scans: 0 };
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

const more: Record<Kind, string> = { reviews: "/", sessions: "/sessions", scans: "/findings" };

// What a page lists under itself. Past what fits, one line leads to the page with all of them.
function LiveList({ kind }: { kind: Kind }) {
  const { data, shown } = use(Live);
  const path = usePathname();
  const all = data?.[kind] ?? [];
  if (!all.length || !data) return null;
  const rows =
    kind === "reviews"
      ? data.reviews.map((row) => ({
          key: row.pull,
          to: page(row.pull),
          title: row.title,
          note: `${short(row.pull)} · ${row.author} · ${age(row.at, data.now)}`,
          busy: false,
          swatch: row.verdict && verdicts[row.verdict],
        }))
      : kind === "sessions"
        ? data.sessions.map((row) => ({
            key: row.pull,
            to: page(row.pull),
            title: row.title ?? `Reviewing ${short(row.pull)}`,
            note: `${row.busy ? "Agent is working" : row.asks ? "Asks you a question" : "Waits for you"}${row.title ? ` · ${short(row.pull)}` : ""}`,
            busy: row.busy,
            swatch: row.verdict && verdicts[row.verdict],
          }))
        : data.scans.map((row) => ({
            key: `${row.kind}-${row.id}`,
            to: `/findings/${row.kind}s/${row.id}`,
            title: `${row.busy ? (row.kind === "scan" ? "Scanning" : "Repairing") : row.kind === "scan" ? "Scan of" : "Repair of"} ${row.repository.slice(row.repository.indexOf("/") + 1)}`,
            note: row.note || (row.kind === "scan" ? "Looking for bugs" : "Fixing findings"),
            busy: row.busy,
            swatch: undefined,
          }));

  return (
    <ul className="mb-1 ml-5.5 flex flex-col border-l border-border-strong pl-2.5 group-data-collapsed/sidebar:hidden">
      {rows.slice(0, shown[kind]).map((row) => (
        <li key={row.key}>
          <Link
            href={row.to}
            aria-current={path === row.to ? "page" : undefined}
            className="flex flex-col rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-surface hover:text-foreground aria-[current=page]:bg-raised aria-[current=page]:text-foreground"
          >
            <span className="flex items-center gap-1.5">
              {row.swatch && <Swatch className={row.swatch.swatch} />}
              <span className="truncate">{row.title}</span>
              {row.swatch && <span className="sr-only">, {row.swatch.label}</span>}
            </span>
            <span className="flex items-center gap-1.5 truncate text-xs text-subtle-foreground">
              {row.busy && <LoaderCircleIcon aria-hidden="true" className="size-3 shrink-0 animate-spin text-lilac" />}
              <span className="truncate">{row.note}</span>
            </span>
          </Link>
        </li>
      ))}
      {all.length > shown[kind] && (
        <li>
          <Link href={more[kind]} className="block rounded-lg px-2.5 py-1.5 text-sm text-lilac hover:bg-surface">
            Show all {all.length}
          </Link>
        </li>
      )}
    </ul>
  );
}

export { LiveCount, LiveList, LiveNav };
export type { Kind };
