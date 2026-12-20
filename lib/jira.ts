import type { PullRequest, View } from "./github.ts";
import { kept } from "./kept.ts";
import { covers } from "./match.ts";
import { trackers, type Tracker } from "./trackers.ts";

type JiraIssue = { key: string; fields: Record<string, unknown> };
type Ticket = {
  key: string;
  url: string;
  status: string;
  // The last sprint the issue was in.
  sprint?: string;
  // In the board's active sprint.
  current: boolean;
  priority?: string;
  assignee?: string;
  // Assigned to someone other than the pull request's author.
  other: boolean;
};
type Sprint = { id: number; name: string; start: number; end: number };

// The first key in the title, else in the branch.
const ticketKey = (pattern: string, title: string, branch = "") =>
  (title.match(new RegExp(pattern)) ?? branch.match(new RegExp(pattern)))?.[0];

// Basic auth with the tracker's email and token. An answer that is not OK says its status only: never the token.
async function ask(tracker: Tracker, path: string) {
  return fetch(`${tracker.site}${path}`, {
    headers: {
      Authorization: `Basic ${Buffer.from(`${tracker.email}:${tracker.token}`).toString("base64")}`,
      Accept: "application/json",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
}

async function json(tracker: Tracker, path: string) {
  const response = await ask(tracker, path);
  if (!response.ok) throw new Error(`Jira answered ${response.status}`);
  return response.json();
}

// ponytail: one search of at most 100 issues per tracker; page through `nextPageToken` if a page ever holds more.
async function issuesRaw(tracker: Tracker, keys: string[]) {
  const fields = `status,assignee,priority,${tracker.sprintField}`;
  const search = await ask(
    tracker,
    `/rest/api/3/search/jql?jql=${encodeURIComponent(`key in (${keys.map((key) => JSON.stringify(key)).join(",")})`)}&fields=${fields}&maxResults=100`,
  );
  if (search.ok)
    return Object.fromEntries(((await search.json()).issues as JiraIssue[]).map((issue) => [issue.key, issue]));
  if (search.status !== 400) throw new Error(`Jira answered ${search.status}`);
  // A key that does not exist fails the whole search, so each is asked for alone, ten at a time.
  const found: Record<string, JiraIssue> = {};
  for (let start = 0; start < keys.length; start += 10)
    await Promise.all(
      keys.slice(start, start + 10).map(async (key) => {
        const one = await ask(tracker, `/rest/api/3/issue/${encodeURIComponent(key)}?fields=${fields}`);
        if (one.ok) found[key] = (await one.json()) as JiraIssue;
        else if (one.status !== 404) throw new Error(`Jira answered ${one.status}`);
      }),
    );
  return found;
}

// Kept for five minutes, under the tracker's id: the token is not in the key.
const jiraIssues = (tracker: Tracker, keys: string[]): Promise<Record<string, JiraIssue>> =>
  keys.length
    ? kept(`jira-issues:${tracker.id}:${keys.toSorted().join(",")}`, 300, () => issuesRaw(tracker, keys))
    : Promise.resolve({});

// The board's active sprint, if the tracker names a board.
async function activeSprint(tracker: Tracker): Promise<Sprint | undefined> {
  if (!tracker.board) return undefined;
  const sprint = await kept(`jira-sprint:${tracker.id}:${tracker.board}`, 600, async (): Promise<Sprint | null> => {
    const found = (await json(tracker, `/rest/agile/1.0/board/${tracker.board}/sprint?state=active`)).values?.[0];
    return found
      ? { id: found.id, name: found.name, start: Date.parse(found.startDate), end: Date.parse(found.endDate) }
      : null;
  });
  return sprint ?? undefined;
}

// The same person in both systems, as far as their names tell: case and spaces do not count.
const sameName = (a: string, b: string) =>
  a.toLowerCase().replace(/\s+/g, "") === b.toLowerCase().replace(/\s+/g, "");

function ticketOf(tracker: Tracker, issue: JiraIssue, sprint: Sprint | undefined, author?: string): Ticket {
  const { fields } = issue;
  const sprints = Array.isArray(fields[tracker.sprintField]) ? (fields[tracker.sprintField] as { id: number; name: string }[]) : [];
  const assignee = (fields.assignee as { displayName?: string } | null | undefined)?.displayName;
  // ponytail: names can differ between GitHub and Jira; add a login-to-Jira-name map to the tracker if false warnings show up.
  return {
    key: issue.key,
    url: `${tracker.site}/browse/${issue.key}`,
    status: (fields.status as { name?: string } | undefined)?.name ?? "",
    sprint: sprints.at(-1)?.name,
    current: Boolean(sprint && sprints.some((item) => item.id === sprint.id)),
    priority: (fields.priority as { name?: string } | null | undefined)?.name,
    assignee,
    other: Boolean(author && assignee && !sameName(author, assignee)),
  };
}

// The Jira ticket of each row, from the first tracker that covers its repository. A tracker that fails gives
// a problem to show, and its rows go without tickets.
async function withTickets(views: View[]): Promise<{ views: View[]; problems: string[] }> {
  const list = trackers();
  if (!list.length) return { views, problems: [] };
  const rows = views.flatMap((view) => view.rows);
  const trackerOf = (row: PullRequest) => list.find((tracker) => covers(tracker.repositories, row.repository));
  const problems: string[] = [];
  const tickets = new Map<string, Ticket>();
  await Promise.all(
    list.map(async (tracker) => {
      const keyed = rows.flatMap((row) => {
        const key = trackerOf(row) === tracker ? ticketKey(tracker.key, row.title, row.branch) : undefined;
        return key ? [{ row, key }] : [];
      });
      if (!keyed.length) return;
      try {
        const [issues, sprint] = await Promise.all([
          jiraIssues(tracker, [...new Set(keyed.map(({ key }) => key))]),
          // A wrong board loses the sprint only: the tickets still show.
          activeSprint(tracker).catch((error) => {
            problems.push(`${tracker.name}, its sprint: ${error instanceof Error ? error.message : "Jira did not answer"}`);
            return undefined;
          }),
        ]);
        for (const { row, key } of keyed)
          if (issues[key]) tickets.set(row.id, ticketOf(tracker, issues[key], sprint, row.author.name));
      } catch (error) {
        problems.push(`${tracker.name}: ${error instanceof Error ? error.message : "Jira did not answer"}`);
      }
    }),
  );
  return {
    views: views.map((view) => ({
      ...view,
      rows: view.rows.map((row) => (tickets.has(row.id) ? { ...row, ticket: tickets.get(row.id) } : row)),
    })),
    problems,
  };
}

// The tickets of pull requests, by number, for a tracker: what the Not shipped yet page shows. The author is
// not known there, so no ticket is marked as someone else's.
const ticketsOf =
  (tracker: Tracker) =>
  async (pulls: { number: number; title: string; branch: string }[]): Promise<Record<number, Ticket>> => {
    const keyed = pulls.flatMap((pull) => {
      const key = ticketKey(tracker.key, pull.title, pull.branch);
      return key ? [{ number: pull.number, key }] : [];
    });
    if (!keyed.length) return {};
    const [issues, sprint] = await Promise.all([
      jiraIssues(tracker, [...new Set(keyed.map(({ key }) => key))]),
      activeSprint(tracker).catch(() => undefined),
    ]);
    return Object.fromEntries(
      keyed.flatMap(({ number, key }) => (issues[key] ? [[number, ticketOf(tracker, issues[key], sprint)]] : [])),
    );
  };

// The work's answer, or the fallback once `ms` have passed. The work goes on, and its answer is kept for next time.
function within<T>(ms: number, work: Promise<T>, fallback: T) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((done) => (timer = setTimeout(() => done(fallback), ms)));
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

async function connected(tracker: Tracker) {
  return `Connected as ${(await json(tracker, "/rest/api/3/myself")).displayName}`;
}

export { activeSprint, connected, jiraIssues, ticketKey, ticketOf, ticketsOf, withTickets, within };
export type { JiraIssue, Sprint, Ticket };
