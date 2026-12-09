import { AsyncLocalStorage } from "node:async_hooks";
import { db } from "./db.ts";

// What GitHub last answered, kept in the database so a page shows at once: also after a restart, and also
// when the answer is old. An old answer is given as it is, and a new one is fetched behind it.
type Loader = { load: () => Promise<unknown>; ttl: number; read: number };
type Kept = {
  loaders: Map<string, Loader>;
  busy: Map<string, Promise<unknown>>;
  outside?: <T>(run: () => T) => T;
};
const store = globalThis as { storyviewKept?: Kept };
const state: Kept = (store.storyviewKept ??= { loaders: new Map(), busy: new Map() });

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
    going = (behind && state.outside ? state.outside(load) : load())
      .then((value) => {
        db()
          .prepare("INSERT OR REPLACE INTO github (key, value, at) VALUES (?, ?, ?)")
          .run(key, JSON.stringify(value), Date.now());
        return value;
      })
      .finally(() => state.busy.delete(key));
    state.busy.set(key, going);
  }
  return going;
}

// `ttl` is how many seconds an answer counts as fresh. Only the first ask for a key waits for GitHub.
async function kept<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  state.loaders.set(key, { load, ttl, read: Date.now() });
  const row = saved(key);
  if (!row) return refresh(key, load) as Promise<T>;
  if (Date.now() - row.at > ttl * 1000) void refresh(key, load, true).catch(() => {});
  return JSON.parse(row.value) as T;
}

// Everything counts as old from now on: shown once more, and fetched again behind it.
const expire = () => void db().prepare("UPDATE github SET at = 0").run();

// Fetches again what a page asked for in the last half hour and has grown old, so the next visit is fresh.
function warm() {
  for (const [key, { load, ttl, read }] of state.loaders) {
    if (Date.now() - read > 30 * 60_000) state.loaders.delete(key);
    else if (Date.now() - (saved(key)?.at ?? 0) > ttl * 1000) void refresh(key, load, true).catch(() => {});
  }
}

// For the page to say what it shows: whether a fetch is under way, and how old the oldest answer is.
// ponytail: of everything asked for in the last minute, not of one page. Track per request if two people use it.
function freshness() {
  const shown = [...state.loaders].filter(([, loader]) => Date.now() - loader.read < 60_000).map(([key]) => key);
  const ages = shown.map((key) => saved(key)?.at).filter((at): at is number => Boolean(at));
  return {
    refreshing: shown.some((key) => state.busy.has(key)),
    age: ages.length ? Math.round((Date.now() - Math.min(...ages)) / 1000) : null,
  };
}

export { adopt, expire, freshness, kept, warm };
