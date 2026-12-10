import { AsyncLocalStorage } from "node:async_hooks";
import { db } from "./db.ts";

// What GitHub last answered, kept in the database so a page shows at once: also after a restart, and also
// when the answer is old. An old answer is given as it is, and a new one is fetched behind it.
type Loader = { load: () => Promise<unknown>; ttl: number; read: number };
type Kept = {
  loaders: Map<string, Loader>;
  busy: Map<string, Promise<unknown>>;
  // The last fetch of a key that failed, until one succeeds.
  failed: Map<string, { message: string; at: number }>;
  // When each answer last came back different from the one before: what makes a page redraw.
  changed: Map<string, number>;
  // When each answer was last fetched in full, and what `newest` said just before.
  full: Map<string, { at: number; version?: string }>;
  // Counts the changes after which every answer is old. See `refresh`.
  changes: number;
  // No fetch behind a page before this moment: GitHub said the rate limit is used up.
  quiet: number;
  outside?: <T>(run: () => T) => T;
};
const store = globalThis as { storyviewKept?: Kept };
// Filled in part by part: in development the object outlives a reload of this file, also one that added a part.
const state = (store.storyviewKept ??= {} as Kept);
state.loaders ??= new Map();
state.busy ??= new Map();
state.failed ??= new Map();
state.changed ??= new Map();
state.full ??= new Map();
state.changes ??= 0;
state.quiet ??= 0;

const saved = (key: string) =>
  db().prepare("SELECT value, at FROM github WHERE key = ?").get(key) as { value: string; at: number } | undefined;

// A fetch that outlives the page that started it must not run as part of that page: Next ends what a
// request began once its answer is sent. `adopt` is called at startup, outside any request, and a fetch
// behind a page then runs from there.
const adopt = () => void (state.outside = AsyncLocalStorage.snapshot());

// One fetch per key at a time, whoever asks. `behind` is for one no page waits for.
function refresh(key: string, load: () => Promise<unknown>, behind = false) {
  let going = state.busy.get(key);
  if (!going) {
    const changes = state.changes;
    going = (behind && state.outside ? state.outside(load) : load())
      .then(
        (value) => {
          const text = JSON.stringify(value);
          if (saved(key)?.value !== text || !state.changed.has(key)) state.changed.set(key, Date.now());
          // An answer asked for before you changed something may not hold the change. It is kept, as old.
          db()
            .prepare("INSERT OR REPLACE INTO github (key, value, at) VALUES (?, ?, ?)")
            .run(key, text, changes === state.changes ? Date.now() : 0);
          state.failed.delete(key);
          return value;
        },
        (error) => {
          const message = error instanceof Error ? error.message : String(error);
          state.failed.set(key, { message, at: Date.now() });
          // Asking on only keeps the limit used up, and every question counts against the same one.
          if (/rate limit/i.test(message)) state.quiet = Date.now() + 10 * 60_000;
          throw error;
        },
      )
      .finally(() => state.busy.delete(key));
    state.busy.set(key, going);
  }
  return going;
}

// Old, and not just tried: after a failure the next try waits half a minute, and after a used up rate
// limit nothing is tried for ten.
const due = (key: string, ttl: number) =>
  Date.now() > state.quiet &&
  Date.now() - (saved(key)?.at ?? 0) > ttl * 1000 &&
  Date.now() - (state.failed.get(key)?.at ?? 0) > 30_000;

// `ttl` is how many seconds an answer counts as fresh. Only the first ask for a key waits for GitHub,
// unless `wait` says an old answer will not do: then it is given only when the fetch fails. `newest` asks
// GitHub cheaply for something that moves whenever what the answer holds is updated: while it says what it
// said before the last full fetch, the answer is kept and counts as fresh again, until that fetch is `every`
// seconds old, for what `newest` cannot see.
async function kept<T>(
  key: string,
  ttl: number,
  fetch: () => Promise<T>,
  wait = false,
  newest?: () => Promise<string>,
  every = 300,
): Promise<T> {
  const load = async () => {
    // A failed check is no reason to skip the fetch.
    const version = newest ? await newest().catch(() => undefined) : undefined;
    const row = saved(key);
    const last = state.full.get(key);
    if (version && version === last?.version && row && row.at > 0 && Date.now() - last.at < every * 1000)
      return JSON.parse(row.value) as T;
    const value = await fetch();
    state.full.set(key, { at: Date.now(), version });
    return value;
  };
  state.loaders.set(key, { load, ttl, read: Date.now() });
  const row = saved(key);
  if (!row) return refresh(key, load) as Promise<T>;
  const old = JSON.parse(row.value) as T;
  if (!due(key, ttl)) return old;
  const going = refresh(key, load, !wait) as Promise<T>;
  if (wait) return going.catch(() => old);
  void going.catch(() => {});
  return old;
}

// What changes by the minute counts as old from now on: shown once more, and fetched again behind it.
// The rest (a past week of the calendar, the list of repositories) would cost GitHub a burst of requests
// on every press of Refresh, for answers that are the same.
function expire() {
  state.changes++;
  const old = db().prepare("UPDATE github SET at = 0 WHERE key = ?");
  for (const [key, { ttl }] of state.loaders) if (ttl <= 300) old.run(key);
}

// Fetches again what a page asked for in the last half hour and has grown old, so the next visit is fresh.
function warm() {
  for (const [key, { load, ttl, read }] of state.loaders) {
    if (Date.now() - read > 30 * 60_000) state.loaders.delete(key);
    else if (due(key, ttl)) void refresh(key, load, true).catch(() => {});
  }
}

// For the page to say what it shows: whether a fetch is under way, when the newest answer came (the page
// redraws when that moves), how old the oldest is, and why a fetch failed. Only the answers that change by
// the minute count, and an old one among them is fetched again from here, so an open page stays current.
// ponytail: of everything a page asked for in the last five minutes, not of one page. Track per request if
// two people use it.
function freshness() {
  const shown = [...state.loaders]
    .filter(([, loader]) => loader.ttl <= 300 && Date.now() - loader.read < 5 * 60_000)
    .map(([key, loader]) => {
      if (due(key, loader.ttl)) void refresh(key, loader.load, true).catch(() => {});
      return key;
    });
  const ats = shown.map((key) => saved(key)?.at).filter((at): at is number => Boolean(at));
  return {
    refreshing: shown.some((key) => state.busy.has(key)),
    stamp: Math.max(0, ...shown.map((key) => state.changed.get(key) ?? saved(key)?.at ?? 0)),
    age: ats.length ? Math.round((Date.now() - Math.min(...ats)) / 1000) : null,
    error: shown.map((key) => state.failed.get(key)?.message).find(Boolean) ?? null,
  };
}

export { adopt, expire, freshness, kept, warm };
