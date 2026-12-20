import type { Happening, Owner } from "./github.ts";

// What the Activity page sends to the browser. Each event is four numbers that point into tables of people and
// pull requests; the words of an event stay on the server until the feed asks for them (see `feedOf`).
type Zoom = "day" | "week" | "month" | "sprint";
// The active sprint of a Jira board, in milliseconds.
type Sprint = { name: string; start: number; end: number };
// A day, a week from Monday or a month, from its first moment to the first of the next, in milliseconds on the
// server's clock.
type Unit = { key: string; label: string; start: number; end: number };
type Person = Owner & { bot: boolean };
// As a tuple, which is some 70 kB less than objects for 1,600 pull requests. `opened` and `ended` are in minutes
// after `base`, before it for one opened or ended before the range. `ended` is null while it is open.
type Pull = [repo: number, number: number, author: number, title: string, opened: number, ended: number | null, merged: boolean];
// Minutes after `base`, the kind as an index into `happenings`, the pull request and the person.
type Tick = [minute: number, kind: number, pull: number, person: number];
type Compact = {
  base: number;
  now: number;
  // The server's time zone, which cuts the days: the browser names them in it too.
  zone: string;
  // Your index in `people`, or -1 when you did nothing in the range.
  me: number;
  people: Person[];
  repos: string[];
  pulls: Pull[];
  // Newest first.
  ticks: Tick[];
  // Oldest first: the last 14 days, 13 weeks and 3 months, and the days of the active sprint up to today.
  units: Record<Exclude<Zoom, "sprint">, Unit[]> & { sprint?: Unit[] };
  sprint?: { name: string; end: number };
};
type Event = Happening & { when: string; day: string };
// An event as the charts read it: `k` is its place in the kinds they tell apart, `pull` and `who` index the tables
// of `Compact`.
type Spot = { at: number; kind: Happening["kind"]; k: number; pull: number; who: number; bot: boolean };
// A pull request over the whole range: its events oldest first, and how it ended. One that was closed and
// reopened is open again.
type Life = {
  pull: number;
  author: number;
  // When it was opened, also before the range.
  start: number;
  // Where its track begins: the opening, or a commit made before it.
  head: number;
  end: number;
  // The last moment drawn: the end, or a later event such as a comment after the merge.
  tail: number;
  // How it ended, also before the range.
  fin?: { at: number; kind: "merged" | "closed" };
  // Its events in the range the zoom shows.
  shown: Spot[];
  reviewed: boolean;
};

const happenings: Happening["kind"][] = [
  "opened",
  "ready",
  "reopened",
  "commits",
  "pushed",
  "comment",
  "review",
  "requested",
  "merged",
  "closed",
];

const DAY = 86_400_000;
const MINUTE = 60_000;
// The most events a feed lists.
const FEED = 200;
// The day of a moment on this machine's clock, as a key that sorts.
const dayKey = (at: Date) => at.toLocaleDateString("en-CA");
const short = (at: number | Date, timeZone?: string) =>
  new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone });
const unit = (key: string, label: string, start: Date, end: Date) => ({ key, label, start: +start, end: +end });

// The 13 weeks and 3 months up to now, and every day they cover.
function unitsAt(now: Date) {
  const [year, month, date] = [now.getFullYear(), now.getMonth(), now.getDate()];
  const monday = date - ((now.getDay() + 6) % 7);
  const week = Array.from({ length: 13 }, (_, index) => {
    const start = new Date(year, month, monday - (12 - index) * 7);
    return unit(dayKey(start), short(start), start, new Date(year, month, monday - (11 - index) * 7));
  });
  const months = Array.from({ length: 3 }, (_, index) => {
    const start = new Date(year, month - 2 + index, 1);
    const end = new Date(year, month - 1 + index, 1);
    return unit(dayKey(start).slice(0, 7), start.toLocaleDateString("en-US", { month: "long" }), start, end);
  });
  // By the calendar: a day with a clock change is not 24 hours long.
  const days = [];
  for (let start = new Date(Math.min(week[0].start, months[0].start)); start <= now; ) {
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
    days.push(unit(dayKey(start), short(start), start, end));
    start = end;
  }
  return { first: days[0].start, days, units: { day: days.slice(-14), week, month: months } };
}

// Newest first in, newest first out.
function compact(events: Happening[], me: string, now: Date, sprint?: Sprint): Compact {
  const { first: base, days, units } = unitsAt(now);
  const people: Person[] = [];
  const person = new Map<string, number>();
  const add = (login: string, avatar = "", bot = login.endsWith("[bot]")) => {
    const known = person.get(login);
    if (known !== undefined) {
      people[known].bot ||= bot;
      people[known].avatar ||= avatar;
      return known;
    }
    person.set(login, people.push({ login, avatar, bot }) - 1);
    return people.length - 1;
  };
  const repos: string[] = [];
  const pulls: Pull[] = [];
  const pull = new Map<string, number>();
  const authors: string[] = [];
  const ticks: Tick[] = [];
  for (const event of events) {
    const at = Date.parse(event.at);
    if (at < base) continue;
    const key = `${event.pull.repository}#${event.pull.number}`;
    let index = pull.get(key);
    if (index === undefined) {
      const known = repos.indexOf(event.pull.repository);
      const repo = known < 0 ? repos.push(event.pull.repository) - 1 : known;
      const minute = (iso: string) => Math.floor((Date.parse(iso) - base) / MINUTE);
      const { state, closedAt } = event.pull;
      const ended = state === "OPEN" || !closedAt ? null : minute(closedAt);
      index = pulls.push([repo, event.pull.number, -1, event.pull.title, minute(event.pull.createdAt), ended, state === "MERGED"]) - 1;
      pull.set(key, index);
      authors.push(event.pull.author);
    }
    const who = add(event.actor.login, event.actor.avatar, event.actor.bot);
    ticks.push([Math.floor((at - base) / MINUTE), happenings.indexOf(event.kind), index, who]);
  }
  // Authors after actors, so an author who did something has the avatar and the bot flag of that.
  authors.forEach((login, index) => (pulls[index][2] = add(login)));
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // A sprint without dates has no days, and then no Sprint zoom.
  const sprintDays = sprint ? days.filter((day) => day.end > sprint.start && day.start < sprint.end) : [];
  return {
    base,
    now: +now,
    zone,
    me: person.get(me) ?? -1,
    people,
    repos,
    pulls,
    ticks,
    units: sprintDays.length ? { ...units, sprint: sprintDays } : units,
    ...(sprint ? { sprint: { name: sprint.name, end: sprint.end } } : {}),
  };
}

// The stretch of time the lifecycles show: the newest unit, today, this week or this month, or the whole sprint.
function rangeOf(units: Unit[], zoom: Zoom) {
  return [zoom === "sprint" ? units[0].start : units.at(-1)!.start, units.at(-1)!.end] as const;
}

// The events of a stretch of time with their words, for the feed: newest first, at most `limit`.
function feedOf(events: Happening[], from: number, to: number, bots: boolean, now: Date, limit = FEED): Event[] {
  const named = (at: Date) => {
    const back = Math.round((new Date(dayKey(now)).getTime() - new Date(dayKey(at)).getTime()) / DAY);
    const long = at.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
    return back === 0 ? "Today" : back === 1 ? `Yesterday, ${long}` : long;
  };
  return events
    .filter((event) => (bots || !event.actor.bot) && Date.parse(event.at) >= from && Date.parse(event.at) < to)
    .slice(0, limit)
    .map((event) => {
      const at = new Date(event.at);
      return { ...event, day: named(at), when: at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) };
    });
}

// The pull requests with events from `from` to `to`, as lifelines. How one ended is GitHub's word on it, also when
// a bot merged it or it ended before the range; without `bots` bot events are not drawn or counted. Newest first in.
function lives(data: Compact, events: Spot[], bots: boolean, from: number, to: number): Life[] {
  const by = Map.groupBy(events.toReversed(), (event) => event.pull);
  return [...by].flatMap(([pull, mine]) => {
    const drawn = bots ? mine : mine.filter((event) => !event.bot);
    const shown = drawn.filter((event) => event.at >= from && event.at < to);
    if (!shown.length) return [];
    const [, , , , opened, ended, merged] = data.pulls[pull];
    const fin = ended === null ? undefined : ({ at: data.base + ended * MINUTE, kind: merged ? "merged" : "closed" } as const);
    const end = fin ? fin.at : data.now;
    const start = data.base + opened * MINUTE;
    return {
      pull,
      author: data.pulls[pull][2],
      start,
      head: Math.min(start, drawn[0].at),
      end,
      tail: Math.max(end, drawn.at(-1)!.at),
      fin,
      shown,
      reviewed: mine.some((event) => event.who === data.me && (event.kind === "comment" || event.kind === "review")),
    };
  });
}

// The events of the pull requests in `fresh` in place of all those of the same pull requests in `old`, and none
// from before `since`. Each pull request in `fresh` has its opening, also from before `since`, so one that has no
// events left in the range still replaces its old copy. Newest first out.
function mergeEvents(old: Happening[], fresh: Happening[], since: string) {
  const key = (event: Happening) => `${event.pull.repository}#${event.pull.number}`;
  const renewed = new Set(fresh.map(key));
  return [...old.filter((event) => !renewed.has(key(event))), ...fresh]
    .filter((event) => event.at >= since)
    .toSorted((a, b) => b.at.localeCompare(a.at));
}

export { compact, FEED, feedOf, happenings, lives, mergeEvents, MINUTE, rangeOf, short };
export type { Compact, Event, Life, Spot, Unit, Zoom };
