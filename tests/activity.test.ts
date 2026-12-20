import assert from "node:assert/strict";
import { test } from "node:test";
import { compact, feedOf, happenings, lives, mergeEvents, MINUTE, rangeOf, type Compact, type Spot } from "../lib/activity.ts";
import type { Happening } from "../lib/github.ts";

const now = new Date(2026, 11, 14, 18, 0);
const pull = {
  repository: "acme/api",
  number: 7,
  title: "Fix the thing",
  author: "ann",
  createdAt: new Date(2026, 11, 12, 8, 15).toISOString(),
  state: "OPEN" as const,
  closedAt: null,
};
const event = (id: string, kind: Happening["kind"], login: string, at: Date, bot = false): Happening => ({
  id,
  kind,
  actor: { login, avatar: `https://avatars/${login}`, bot },
  at: at.toISOString(),
  pull,
  text: `words of ${id}`,
});
// Newest first, as GitHub's activity comes.
const events = [
  event("c", "review", "bob", new Date(2026, 11, 14, 9, 30)),
  event("b", "comment", "dependabot[bot]", new Date(2026, 11, 13, 12, 0), true),
  event("a", "opened", "carol", new Date(2026, 11, 12, 8, 15)),
  event("old", "comment", "bob", new Date(2026, 5, 1)),
];

test("the page gets each event as four numbers into tables of people and pull requests", () => {
  const data = compact(events, "bob", now);
  assert.equal(data.ticks.length, 3, "events before the first day are left out");
  const [minute, kind, index, who] = data.ticks[0];
  assert.equal(new Date(data.base + minute * MINUTE).getTime(), new Date(2026, 11, 14, 9, 30).getTime());
  assert.equal(happenings[kind], "review");
  assert.equal(data.people[who].login, "bob");
  assert.equal(data.me, who);
  const ann = data.people.findIndex((person) => person.login === "ann");
  assert.deepEqual(data.pulls[index].slice(1, 4), [7, ann, "Fix the thing"]);
  assert.equal(data.repos[data.pulls[index][0]], "acme/api");
  assert.equal(data.people.find((person) => person.login === "dependabot[bot]")?.bot, true);
  assert.equal(data.people[ann].avatar, "", "an author who did nothing has no avatar");
  assert.equal(data.units.day.at(-1)!.key, "2026-12-14");
  assert.equal(data.units.day.length, 14, "only the days the chart shows");
  assert.equal(data.zone, Intl.DateTimeFormat().resolvedOptions().timeZone);
  assert.equal(data.units.week.length, 13);
  assert.equal(data.units.month.length, 3);
  assert.ok(!JSON.stringify(data).includes("words of"), "no words of events reach the page");
});

test("the feed has the words of one stretch of time, newest first, without bots unless asked", () => {
  const day = (date: number) => +new Date(2026, 11, date);
  const people = feedOf(events, day(12), day(15), false, now);
  assert.deepEqual(people.map((item) => item.id), ["c", "a"]);
  assert.equal(people[0].day, "Today");
  assert.equal(people[0].text, "words of c");
  assert.deepEqual(feedOf(events, day(13), day(14), true, now).map((item) => item.id), ["b"]);
  assert.equal(feedOf(events, day(12), day(15), true, now, 1).length, 1);
});

// Spots as the charts decode them, oldest last; only `kind`, `at`, `who` and `bot` matter to a lifeline.
const spots = (data: Compact, list: [Spot["kind"], Date, number, boolean?][]): Spot[] =>
  list.map(([kind, at, who, bot = false]) => ({ at: +at, kind, k: 0, pull: 0, who, bot }));

test("a pull request a bot merged is finished, also with bots hidden, and its bot events are not drawn", () => {
  const mergedAt = new Date(2026, 11, 14, 10).toISOString();
  const done = events.slice(0, 3).map((item) => ({ ...item, pull: { ...pull, state: "MERGED" as const, closedAt: mergedAt } }));
  const data = compact(done, "bob", now);
  const list = spots(data, [
    ["merged", new Date(2026, 11, 14, 10), 1, true],
    ["review", new Date(2026, 11, 14, 9, 30), 0],
  ]);
  const [life] = lives(data, list, false, data.base, data.now);
  assert.equal(life.fin?.kind, "merged");
  assert.equal(life.end, +new Date(2026, 11, 14, 10));
  assert.deepEqual(life.shown.map((event) => event.kind), ["review"]);
  assert.deepEqual(lives(data, list, true, data.base, data.now)[0].shown.length, 2);
});

test("a pull request opened before the range is opened when GitHub says, not at its first event in it", () => {
  const opened = new Date(2026, 5, 1, 12);
  const old = [event("c", "comment", "bob", new Date(2026, 11, 13, 9))].map((item) => ({
    ...item,
    pull: { ...pull, createdAt: opened.toISOString() },
  }));
  const data = compact(old, "bob", now);
  assert.ok(data.pulls[0][4] < 0, "minutes before the range");
  const [life] = lives(data, spots(data, [["comment", new Date(2026, 11, 13, 9), 0]]), false, data.base, data.now);
  assert.equal(life.start, +opened);
  assert.equal(life.fin, undefined);
  assert.equal(life.end - life.start, data.now - +opened, "open since it was opened");
});

test("a pull request that ended before the range is finished then, not open to now", () => {
  const closedAt = new Date(2026, 5, 3).toISOString();
  const old = [event("c", "comment", "bob", new Date(2026, 11, 13, 9))].map((item) => ({
    ...item,
    pull: { ...pull, createdAt: new Date(2026, 5, 1).toISOString(), state: "CLOSED" as const, closedAt },
  }));
  const data = compact(old, "bob", now);
  const [life] = lives(data, spots(data, [["comment", new Date(2026, 11, 13, 9), 0]]), false, data.base, data.now);
  assert.deepEqual(life.fin, { at: +new Date(2026, 5, 3), kind: "closed" });
  assert.equal(life.end, +new Date(2026, 5, 3));
});

test("a refresh puts the newer copy of a pull request in place of the old one and drops what left the range", () => {
  const on = (number: number, title: string) => ({ ...pull, number, title });
  const at = (date: number) => new Date(2026, 11, date).toISOString();
  const old: Happening[] = [
    { ...event("a2", "comment", "bob", new Date(at(10))), pull: on(1, "Old title") },
    { ...event("a1", "opened", "ann", new Date(at(2))), pull: on(1, "Old title") },
    { ...event("b1", "review", "bob", new Date(at(9))), pull: on(2, "Untouched") },
    { ...event("c1", "comment", "bob", new Date(at(1))), pull: on(3, "Left the range") },
  ];
  // The newer copy of 1 lost its comment, which was deleted, and gained a review.
  const fresh: Happening[] = [
    { ...event("a3", "review", "carol", new Date(at(12))), pull: on(1, "New title") },
    { ...event("a1", "opened", "ann", new Date(at(2))), pull: on(1, "New title") },
  ];
  const list = mergeEvents(old, fresh, at(2));
  assert.deepEqual(list.map((item) => item.id), ["a3", "b1", "a1"]);
  assert.deepEqual([...new Set(list.map((item) => item.pull.title))], ["New title", "Untouched"]);
});

test("the sprint zoom has a day for each day of the active sprint, up to today", () => {
  const start = new Date(2026, 11, 11).getTime();
  const sprint = { id: 1, name: "S1", start, end: new Date(2026, 11, 24).getTime() };
  const data = compact(events, "bob", now, sprint);
  assert.equal(data.units.sprint?.length, 4);
  assert.equal(data.units.sprint?.[0].start, start);
  assert.deepEqual(data.sprint, { name: "S1", end: sprint.end });
  assert.equal(compact(events, "bob", now).units.sprint, undefined);
  // A sprint without dates has no days, so there is no Sprint zoom to break.
  assert.equal(compact(events, "bob", now, { name: "S2", start: NaN, end: NaN }).units.sprint, undefined);
});

test("lifecycles show today for Day, this week for Week, this month for Month and the whole sprint for Sprint", () => {
  const sprint = { name: "S1", start: new Date(2026, 11, 11).getTime(), end: new Date(2026, 11, 24).getTime() };
  const { units } = compact(events, "bob", now, sprint);
  const range = (from: Date, to: Date) => [from.getTime(), to.getTime()];
  assert.deepEqual(rangeOf(units.day, "day"), range(new Date(2026, 11, 14), new Date(2026, 11, 15)));
  assert.deepEqual(rangeOf(units.week, "week"), range(new Date(2026, 11, 14), new Date(2026, 11, 21)), "from Monday");
  assert.deepEqual(rangeOf(units.month, "month"), range(new Date(2026, 11, 1), new Date(2027, 0, 1)));
  assert.deepEqual(rangeOf(units.sprint!, "sprint"), range(new Date(2026, 11, 11), new Date(2026, 11, 15)));
});
