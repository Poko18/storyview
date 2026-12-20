import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { saveTracker, trackers } = await import("../lib/trackers.ts");
const { jiraIssues, ticketKey, ticketOf, ticketsOf, withTickets, within } = await import("../lib/jira.ts");

saveTracker({ name: "Acme", site: "https://acme.atlassian.net", email: "me@acme.test", token: "t0k", repositories: ["acme/*"] });
const [tracker] = trackers();

// Answers by the start of the path, and the requests that came.
const asked: { url: string; auth: string }[] = [];
function answer(routes: [prefix: string, status: number, body?: unknown][]) {
  asked.length = 0;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    asked.push({ url, auth: String((init?.headers as Record<string, string>)?.Authorization) });
    const [, status, body] = routes.find(([prefix]) => path.startsWith(prefix)) ?? ["", 404];
    return new Response(JSON.stringify(body ?? {}), { status });
  }) as typeof fetch;
}

const issue = (key: string) => ({
  key,
  fields: {
    status: { name: "In Progress" },
    assignee: { displayName: "Ana Li" },
    priority: { name: "High" },
    customfield_10020: [
      { id: 3, name: "S3" },
      { id: 4, name: "S4" },
    ],
  },
});

test("the ticket key comes from the title, then the branch", () => {
  assert.equal(ticketKey("[A-Z]+-\\d+", "fix(ACME-12): x", "fix/ACME-99--y"), "ACME-12");
  assert.equal(ticketKey("[A-Z]+-\\d+", "fix: x", "fix/ACME-99--y"), "ACME-99");
  assert.equal(ticketKey("[A-Z]+-\\d+", "fix: x"), undefined);
});

test("an issue becomes a ticket: sprint, priority, and an assignee who is not the author", () => {
  const ticket = ticketOf(tracker, issue("ACME-1"), { id: 4, name: "S4", start: 0, end: 1 }, "Bo Chen");
  assert.deepEqual(ticket, {
    key: "ACME-1",
    url: "https://acme.atlassian.net/browse/ACME-1",
    status: "In Progress",
    sprint: "S4",
    current: true,
    priority: "High",
    assignee: "Ana Li",
    other: true,
  });
  assert.equal(ticketOf(tracker, issue("ACME-1"), undefined, "ana  li").other, false);
  assert.equal(ticketOf(tracker, issue("ACME-1"), undefined, undefined).other, false);
  const bare = ticketOf(tracker, { key: "ACME-2", fields: { status: { name: "To Do" } } }, { id: 4, name: "S4", start: 0, end: 1 });
  assert.deepEqual([bare.current, bare.sprint, bare.priority, bare.other], [false, undefined, undefined, false]);
});

test("one unknown key does not lose the others", async () => {
  answer([
    ["/rest/api/3/search/jql", 400],
    ["/rest/api/3/issue/ACME-1", 200, issue("ACME-1")],
    ["/rest/api/3/issue/NOPE-9", 404],
  ]);
  const found = await jiraIssues(tracker, ["ACME-1", "NOPE-9"]);
  assert.deepEqual(Object.keys(found), ["ACME-1"]);
  assert.equal(asked[0].auth, `Basic ${Buffer.from("me@acme.test:t0k").toString("base64")}`);
  assert.match(decodeURIComponent(asked[0].url), /key in \("ACME-1","NOPE-9"\)/);
});

const view = (title: string) => [
  {
    id: "review",
    label: "",
    total: 1,
    rows: [{ id: "1", repository: "acme/app", number: 1, title, author: { login: "bo", avatar: "", name: "Bo Chen" } }],
  },
] as never;

test("rows get their tickets", async () => {
  answer([["/rest/api/3/search/jql", 200, { issues: [issue("ACME-5")] }]]);
  const result = await withTickets(view("fix(ACME-5): x"));
  assert.equal(result.views[0].rows[0].ticket?.key, "ACME-5");
  assert.equal(result.views[0].rows[0].ticket?.other, true);
  assert.deepEqual(result.problems, []);
});

test("a failing Jira gives a problem, not an error, and never the token", async () => {
  answer([["/", 401]]);
  const result = await withTickets(view("fix(ACME-6): x"));
  assert.equal(result.views[0].rows[0].ticket, undefined);
  assert.match(result.problems[0], /Acme: Jira answered 401/);
  assert.equal(JSON.stringify(result).includes("t0k"), false);
});

test("after a failed batch, the issues are asked for at the same time", async () => {
  let open = 0;
  let most = 0;
  globalThis.fetch = (async (url: string) => {
    const path = new URL(url).pathname;
    if (path.startsWith("/rest/api/3/search/jql")) return new Response("{}", { status: 400 });
    open += 1;
    most = Math.max(most, open);
    await new Promise((done) => setTimeout(done, 5));
    open -= 1;
    const key = path.split("/").at(-1)!;
    return key.startsWith("PAR-") ? new Response(JSON.stringify(issue(key))) : new Response("{}", { status: 404 });
  }) as typeof fetch;
  const found = await jiraIssues(tracker, ["PAR-1", "PAR-2", "PAR-3", "UTF-8"]);
  assert.deepEqual(Object.keys(found).toSorted(), ["PAR-1", "PAR-2", "PAR-3"]);
  assert.ok(most > 1, `at most ${most} at the same time`);
});

test("a board that fails loses the sprint, not the tickets", async () => {
  saveTracker({ ...trackers()[0], token: "", board: 77 });
  answer([
    ["/rest/agile/1.0/board/", 404],
    ["/rest/api/3/search/jql", 200, { issues: [issue("ACME-8")] }],
  ]);
  const result = await withTickets(view("fix(ACME-8): x"));
  assert.equal(result.views[0].rows[0].ticket?.key, "ACME-8");
  assert.equal(result.views[0].rows[0].ticket?.current, false);
  assert.match(result.problems.join(" "), /sprint.*404/i);
});

test("work that takes too long gives the fallback", async () => {
  assert.equal(await within(10, new Promise(() => {}), "late"), "late");
  assert.equal(await within(1000, Promise.resolve("on time"), "late"), "on time");
});

test("pull requests of a pin get their tickets by number", async () => {
  answer([["/rest/api/3/search/jql", 200, { issues: [issue("ACME-7")] }]]);
  const tickets = await ticketsOf(tracker)([
    { number: 3, title: "fix: x", branch: "fix/ACME-7--x" },
    { number: 4, title: "chore: y", branch: "chore/y" },
  ]);
  assert.deepEqual(Object.keys(tickets), ["3"]);
  assert.equal(tickets[3].key, "ACME-7");
});
