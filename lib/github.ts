import "server-only";
import type { Ticket } from "./jira.ts";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cacheLife, cacheTag } from "next/cache";
import { pullOf } from "@/lib/agents";
import { elapsed } from "@/lib/format";
import { kept } from "@/lib/kept";
import { mergeEvents } from "@/lib/activity";
import { retried, scopes, unique } from "@/lib/search";

type Owner = { login: string; avatar: string; name?: string };
type Reviewer = Owner & { state: string };
type Verdict = "merged" | "closed" | "draft" | "approved" | "changes" | "required" | "none";
type Checks = "passing" | "failing" | "pending" | "none";

type PullRequest = {
  id: string;
  number: number;
  title: string;
  url: string;
  repository: string;
  author: Owner;
  // The people still asked (PENDING), then the latest answer of each who has reviewed.
  reviewers: Reviewer[];
  // Somebody has reviewed it.
  reviewed: boolean;
  verdict: Verdict;
  checks: Checks;
  threads: number;
  unresolved: number;
  // When each reviewer or commenter other than the author last approved, asked for changes or commented: a second
  // comment or approval leaves their verdict as it was, and a review drafted first can be submitted after newer ones.
  said?: Record<string, Record<string, string>>;
  // GitHub cannot merge it as it is.
  conflict: boolean;
  // GitHub has not worked out yet whether it merges, as after a push to either branch: `conflict` says nothing.
  unsettled?: boolean;
  updated: string;
  updatedAt: string;
  createdAt: string;
  // What the local agent has done with it. Filled in per request, from this machine's database.
  agent?: "working" | "asking" | "background" | "queued" | "reviewed" | "sent";
  // The head commit and branch.
  sha?: string;
  branch?: string;
  // Set aside from "Needs review": by you ("hidden") or by a title marker ("kept"). Filled in per request.
  shown?: "yes" | "hidden" | "kept";
  // The labels of the title markers it matches.
  labels?: string[];
  // Its Jira ticket. Filled in per request.
  ticket?: Ticket;
  // Its match for the regex in Settings that groups the table. Filled in per request.
  group?: string;
};

type View = { id: string; label: string; rows: PullRequest[]; total: number };

type Stat = { label: string; value: string; delta?: string; note: string; trend?: number[] };
type Category = { label: string; count: number; swatch: string };

// Pull requests opened on one day, counted per outcome in the order of the categories.
type Day = { date: string; counts: number[] };

type Requests = { nodes: { requestedReviewer: { login?: string; name?: string; avatarUrl?: string } | null }[] };
type Opinions = { nodes: { state: string; author?: { login: string; avatarUrl: string } | null }[] };

type PullNode = {
  id: string;
  number: number;
  title: string;
  url: string;
  state: string;
  isDraft: boolean;
  updatedAt: string;
  createdAt: string;
  reviewDecision: string | null;
  mergeable: string;
  headRefOid: string;
  headRefName: string;
  repository: { nameWithOwner: string };
  author: { login: string; avatarUrl: string; name?: string | null } | null;
  reviewRequests: Requests;
  latestOpinionatedReviews: Opinions;
  writers: Opinions;
  reviews: {
    totalCount: number;
    nodes?: (Opinions["nodes"][number] & { submittedAt?: string; author?: { __typename?: string } | null })[];
  };
  reviewThreads: { totalCount: number; nodes: { isResolved: boolean }[] };
  comments: { nodes: { createdAt: string; author: { login: string; __typename: string } | null }[] };
  commits: { nodes: { commit: { statusCheckRollup: { state: string } | null } }[] };
};

const DAY = 86_400_000;
// Everything read from GitHub carries this tag, so the refresh button can drop it all at once.
const TAG = "github";

const checkStates: Record<string, Checks> = {
  SUCCESS: "passing",
  FAILURE: "failing",
  ERROR: "failing",
  PENDING: "pending",
  EXPECTED: "pending",
};

const reviewStates: Record<string, Verdict> = {
  APPROVED: "approved",
  CHANGES_REQUESTED: "changes",
  REVIEW_REQUIRED: "required",
};

const categories = [
  { label: "Merged", filter: "is:merged", swatch: "bg-iris" },
  { label: "Open", filter: "is:open draft:false", swatch: "bg-mint" },
  { label: "Draft", filter: "is:open draft:true", swatch: "bg-sun" },
  { label: "Closed", filter: "is:closed is:unmerged", swatch: "bg-ink-400" },
];

// Asked again every minute, so a new `gh auth login` or `gh auth refresh` is picked up without a restart.
let cli = { token: "", at: 0 };

// The token of whoever runs the app: GITHUB_TOKEN, or else a signed-in GitHub CLI.
function token() {
  const fromEnv = process.env.GITHUB_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  if (Date.now() - cli.at < 60_000) return cli.token || undefined;
  try {
    const fresh = execFileSync("gh", ["auth", "token"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 5000 });
    cli = { token: fresh.trim(), at: Date.now() };
  } catch (error) {
    // No GitHub CLI, not signed in, or the keychain did not answer in time. A token that worked stays, and the
    // CLI is asked again in 5 seconds: one failed lookup must not show every page signed out for a minute.
    const { stderr, message } = error as { stderr?: string; message: string };
    console.warn(`gh auth token failed: ${stderr?.trim() || message}`);
    cli.at = Date.now() - 55_000;
  }
  return cli.token || undefined;
}

// A file as it is at a commit, line by line. A commit never changes, so what was read is kept.
// ponytail: the last 200 files asked for, in memory. They are read again after a restart.
const texts = new Map<string, string[]>();
async function fileLines(token: string, owner: string, repository: string, path: string, sha: string) {
  const key = `${owner}/${repository}@${sha}:${path}`.toLowerCase();
  const kept = texts.get(key);
  if (kept) return kept;
  const response = await fetch(
    `https://api.github.com/repos/${owner}/${repository}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${sha}`,
    { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github.raw+json" }, cache: "no-store" },
  );
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for the file.`);
  const text = await response.text();
  if (text.length > 2_000_000) throw new Error("The file is too large to show.");
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  if (texts.size >= 200) texts.delete(texts.keys().next().value!);
  texts.set(key, lines);
  return lines;
}

async function graphql(token: string, query: string) {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query }),
  });
  const body = await response.json().catch(() => ({}));
  // GitHub answers with partial data plus errors when one organization blocks the token. The rest is still
  // usable, unless a whole field of the query came back empty.
  if (!body.data || (body.errors && Object.values(body.data).includes(null))) {
    throw new Error(`GitHub: ${body.errors?.[0]?.message ?? body.message ?? response.statusText}`, {
      cause: response.status,
    });
  }
  return body.data;
}

// A production build hides the message of an error thrown inside a cached function. GitHub is then asked
// once more, outside the cache, for the usual reasons: a rejected token, a rate limit, no network.
async function explain(error: unknown) {
  const told = error instanceof Error ? error : new Error(String(error));
  if (!told.message.startsWith("An error occurred in the Server Components render")) return told;
  const personal = token();
  const again =
    personal &&
    (await graphql(personal, "{ viewer { login } }").then(
      () => null,
      (reason: Error) => reason,
    ));
  return again || new Error("GitHub request failed. The server log has the reason.");
}

// One pull request has its own tag, so a change made on its page does not drop the whole dashboard.
const pullTag = (owner: string, repository: string, number: number) =>
  `pull:${owner}/${repository}#${number}`.toLowerCase();

const day = (time: number) => new Date(time).toISOString().slice(0, 10);
const ago = (iso: string) => elapsed((Date.now() - Date.parse(iso)) / 1000);

async function viewerRaw(token: string) {
  const data = await graphql(
    token,
    `
      {
        viewer {
          login
          name
          avatarUrl
          organizations(first: 100) {
            nodes {
              login
              avatarUrl
            }
          }
        }
      }
    `,
  );
  const self: Owner = { login: data.viewer.login, avatar: data.viewer.avatarUrl };
  const orgs: Owner[] = data.viewer.organizations.nodes
    .filter(Boolean)
    .map((org: { login: string; avatarUrl: string }) => ({ login: org.login, avatar: org.avatarUrl }));

  return {
    ...self,
    name: (data.viewer.name as string | null) ?? self.login,
    owners: [self, ...orgs],
  };
}

// ponytail: every number is a live search count, nothing is stored. Move to a synced database when history
// beyond 12 weeks, or more owners than fit in GitHub's 256-character search query, is needed.
// Open pull requests of one person fit in one page, so the first two views are complete, not a sample.
const views = [
  { id: "review", label: "Needs my review", filter: "is:open review-requested:@me", first: 100 },
  { id: "mine", label: "Mine", filter: "is:open author:@me", first: 100 },
  { id: "recent", label: "All recent", filter: "", first: 30 },
];

// GitHub sets reviewDecision only where branch protection requires reviews. Elsewhere the latest reviews decide.
const decided = ({ nodes }: Opinions): Verdict =>
  nodes.some((review) => review.state === "CHANGES_REQUESTED")
    ? "changes"
    : nodes.some((review) => review.state === "APPROVED")
      ? "approved"
      : "none";

const verdictOf = (node: {
  state: string;
  isDraft: boolean;
  reviewDecision: string | null;
  writers: Opinions;
}): Verdict =>
  node.state === "MERGED"
    ? "merged"
    : node.state === "CLOSED"
      ? "closed"
      : node.isDraft
        ? "draft"
        : node.reviewDecision
          ? (reviewStates[node.reviewDecision] ?? "none")
          : decided(node.writers);

// Who was asked and has not answered, then the latest answer of each who has (including comments-only reviews
// by non-authors). A team GitHub hides from this token comes back as null.
const reviewersOf = (node: {
  author?: { login: string } | null;
  reviewRequests: Requests;
  latestOpinionatedReviews: Opinions;
  reviews?: { nodes?: Opinions["nodes"] };
}): Reviewer[] =>
  [
    ...node.reviewRequests.nodes.flatMap(({ requestedReviewer: reviewer }) =>
      reviewer
        ? [{ login: reviewer.login ?? reviewer.name ?? "team", avatar: reviewer.avatarUrl ?? "", state: "PENDING" }]
        : [],
    ),
    ...node.latestOpinionatedReviews.nodes.map((review) => ({
      login: review.author?.login ?? "ghost",
      avatar: review.author?.avatarUrl ?? "",
      state: review.state,
    })),
    ...(node.reviews?.nodes ?? [])
      .toReversed()
      .filter((review) => review.state === "COMMENTED" && review.author?.login && review.author.login !== node.author?.login)
      .map((review) => ({
        login: review.author!.login,
        avatar: review.author!.avatarUrl ?? "",
        state: "COMMENTED",
      })),
  ].filter((reviewer, index, all) => all.findIndex((other) => other.login === reviewer.login) === index);

async function list(token: string, filter: string, first: number) {
  const data = await graphql(
    token,
    `{
      pulls: search(type: ISSUE, first: ${first}, query: "is:pr sort:updated-desc ${filter}") {
        issueCount
        nodes {
          ... on PullRequest {
            id number title url state isDraft updatedAt createdAt reviewDecision mergeable headRefOid headRefName
            repository { nameWithOwner }
            author { login avatarUrl ... on User { name } }
            reviewRequests(first: 10) {
              nodes {
                requestedReviewer {
                  ... on User { login avatarUrl }
                  ... on Bot { login avatarUrl }
                  ... on Mannequin { login avatarUrl }
                  ... on Team { name avatarUrl }
                }
              }
            }
            latestOpinionatedReviews(first: 20) { nodes { state author { login avatarUrl } } }
            writers: latestOpinionatedReviews(first: 20, writersOnly: true) { nodes { state } }
            reviews(last: 30) { totalCount nodes { state submittedAt author { login avatarUrl __typename } } }
            reviewThreads(first: 100) { totalCount nodes { isResolved } }
            comments(last: 30) { nodes { createdAt author { login __typename } } }
            commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
          }
        }
      }
    }`,
  );

  const rows = (data.pulls.nodes as (PullNode | null)[])
    .filter((node): node is PullNode => Boolean(node?.id))
    .map<PullRequest>((node) => ({
      id: node.id,
      number: node.number,
      title: node.title,
      url: node.url,
      repository: node.repository.nameWithOwner,
      author: {
        login: node.author?.login ?? "ghost",
        avatar: node.author?.avatarUrl ?? "",
        ...(node.author?.name ? { name: node.author.name } : {}),
      },
      sha: node.headRefOid,
      branch: node.headRefName,
      verdict: verdictOf(node),
      checks: checkStates[node.commits.nodes[0]?.commit.statusCheckRollup?.state ?? ""] ?? "none",
      reviewers: reviewersOf(node),
      threads: node.reviewThreads.totalCount,
      // ponytail: counted in the first 100 threads. Page through them when a pull request has more.
      unresolved: node.reviewThreads.nodes.filter((thread) => !thread.isResolved).length,
      said: [
        ...(node.reviews.nodes ?? []).map((review) => ({
          by: review.author?.login,
          bot: review.author?.__typename === "Bot",
          at: review.submittedAt,
          state: review.state,
        })),
        ...node.comments.nodes.map((comment) => ({
          by: comment.author?.login,
          bot: comment.author?.__typename === "Bot",
          at: comment.createdAt,
          state: "COMMENTED",
        })),
      ]
        // A bot's verdict counts, its comments not: deploy previews, build reports and bot reviews come on every push.
        .filter(({ bot, state }) => !(bot && state === "COMMENTED"))
        .reduce<NonNullable<PullRequest["said"]>>((last, { by = "ghost", at, state }) => {
          if (at && by !== node.author?.login && at > (last[by]?.[state] ?? "")) (last[by] ??= {})[state] = at;
          return last;
        }, {}),
      conflict: node.mergeable === "CONFLICTING",
      unsettled: node.mergeable === "UNKNOWN",
      reviewed: node.reviews.totalCount > 0,
      updated: ago(node.updatedAt),
      updatedAt: node.updatedAt,
      createdAt: node.createdAt,
    }));

  return { rows, total: data.pulls.issueCount as number };
}

// The outcome card and its heatmap cover one year, so their totals agree.
const DAYS = 360;
const WINDOW = 7;
const PAGES = 10;

// Every pull request opened in the range, as one count per day and outcome. GitHub search returns at most
// 1,000 results per query and pages only one after another, so the range is read in week-long windows side by side.
// ponytail: a window with more than 1,000 pull requests is cut off there. Shrink WINDOW if that happens.
// One week of opened pull requests, counted per day and outcome. A past week is kept for hours, because it
// rarely changes and the year costs about 60 requests. The last five weeks are kept for minutes: new pull
// requests show up soon, and recent ones are still being merged and closed.
async function weekRaw(token: string, scope: string, index: number) {
  const from = index * WINDOW * DAY;
  const counted: Record<string, number[]> = {};
  let after = "";
  // ponytail: a week with more than 1,000 pull requests loses the rest. Split the week by day then.
  for (let page = 0; page < PAGES; page++) {
    const data = await graphql(
      token,
      `{ pulls: search(type: ISSUE, first: 100, ${after} query: "is:pr created:${day(from)}..${day(from + (WINDOW - 1) * DAY)} ${scope}") {
        pageInfo { hasNextPage endCursor }
        nodes { ... on PullRequest { createdAt state isDraft } }
      } }`,
    );
    for (const node of data.pulls.nodes as ({ createdAt?: string; state: string; isDraft: boolean } | null)[]) {
      if (!node?.createdAt) continue;
      const counts = (counted[node.createdAt.slice(0, 10)] ??= categories.map(() => 0));
      counts[node.state === "MERGED" ? 0 : node.state === "CLOSED" ? 3 : node.isDraft ? 2 : 1]++;
    }
    if (!data.pulls.pageInfo.hasNextPage) break;
    after = `after: "${data.pulls.pageInfo.endCursor}",`;
  }
  return counted;
}

async function calendarRaw(token: string, owners: string[]): Promise<Day[]> {
  const scope = owners.map((owner) => `user:${owner}`).join(" ");
  const today = Date.now();
  const start = today - DAYS * DAY;
  // Weeks are counted from a fixed point in time, so a past week keeps its place in the cache from day to day.
  const first = Math.floor(start / (WINDOW * DAY));
  const last = Math.floor(today / (WINDOW * DAY));
  const weeks = await Promise.all(
    Array.from({ length: last - first + 1 }, (_, index) => week(token, scope, first + index, first + index > last - 5)),
  );
  const counted = Object.assign({}, ...weeks) as Record<string, number[]>;

  return Array.from({ length: DAYS + 1 }, (_, index) => {
    const date = day(start + index * DAY);
    return { date, counts: counted[date] ?? categories.map(() => 0) };
  });
}

async function pullViewsRaw(token: string, owners: string[], everywhere: boolean): Promise<View[]> {
  const scope = owners.map((owner) => `user:${owner}`).join(" ");
  // With no organization picked, your own views also reach repositories outside your organizations.
  const lists = await Promise.all(
    views.map((view) => list(token, `${view.filter} ${everywhere && view.filter ? "" : scope}`, view.first)),
  );
  return views.map((view, index) => ({ id: view.id, label: view.label, ...lists[index] }));
}

// The pull requests opened on one day, which the heatmap asks for when a day is clicked. Cached apart from
// the views, so a click costs one request and not four.
// Whatever their outcome: the table narrows the day by its own filters, which you can then widen again.
async function openedOnRaw(token: string, owners: string[], date: string): Promise<View> {
  const scope = owners.map((owner) => `user:${owner}`).join(" ");
  return { id: "day", label: date, ...(await list(token, `created:${date} ${scope}`, 100)) };
}

// What a rule can be limited to: your repositories and those of your organizations, most recently pushed
// first, and the people of your organizations. An organization lists its own repositories: your list alone
// leaves out the ones you reach through a team.
// ponytail: the first 100 of each. Search GitHub as you type when someone has more.
async function choicesRaw(token: string) {
  const data = await graphql(
    token,
    `
      {
        viewer {
          login
          avatarUrl
          repositories(
            first: 100
            orderBy: { field: PUSHED_AT, direction: DESC }
            affiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]
          ) {
            nodes {
              nameWithOwner
            }
          }
          organizations(first: 20) {
            nodes {
              login
              repositories(first: 100, orderBy: { field: PUSHED_AT, direction: DESC }) {
                nodes {
                  nameWithOwner
                }
              }
              membersWithRole(first: 100) {
                nodes {
                  login
                  avatarUrl
                }
              }
            }
          }
        }
      }
    `,
  );
  type Person = { login: string; avatarUrl: string };
  type Named = { nameWithOwner: string };
  const orgs = (
    data.viewer.organizations.nodes as {
      login: string;
      repositories: { nodes: Named[] };
      membersWithRole: { nodes: Person[] };
    }[]
  ).filter(Boolean);
  const people = new Map<string, string>([[data.viewer.login, data.viewer.avatarUrl]]);
  for (const person of orgs.flatMap((org) => org.membersWithRole.nodes).filter(Boolean))
    people.set(person.login, person.avatarUrl);
  return {
    owners: [data.viewer.login as string, ...orgs.map((org) => org.login)],
    repositories: [
      ...new Set(
        [...orgs.flatMap((org) => org.repositories.nodes), ...(data.viewer.repositories.nodes as Named[])]
          .filter(Boolean)
          .map((node) => node.nameWithOwner),
      ),
    ],
    people: [...people].map(([login, avatar]) => ({ login, avatar })),
  };
}

// Something that happened on a pull request.
type Happening = {
  id: string;
  kind: "opened" | "commits" | "comment" | "review" | "merged" | "closed" | "reopened" | "requested" | "pushed" | "ready";
  actor: Owner & { bot: boolean };
  at: string;
  // `closedAt` with `state` as GitHub has it now: it may have ended before the range.
  pull: {
    repository: string;
    number: number;
    title: string;
    author: string;
    createdAt: string;
    state: "OPEN" | "CLOSED" | "MERGED";
    closedAt: string | null;
  };
  // The words of a comment or review, the title of the last commit, or who was asked.
  text?: string;
  count?: number;
  state?: string;
};

type Actor = { __typename?: string; login: string; avatarUrl: string } | null;
type Event = {
  __typename: string;
  id: string;
  createdAt?: string;
  submittedAt?: string;
  state?: string;
  bodyText?: string;
  actor?: Actor;
  author?: Actor;
  requestedReviewer?: { login?: string; name?: string } | null;
  commit?: { messageHeadline: string; committedDate: string; author: { name: string | null; user: Actor } | null };
};

const eventKinds: Record<string, Happening["kind"]> = {
  IssueComment: "comment",
  PullRequestReview: "review",
  MergedEvent: "merged",
  ClosedEvent: "closed",
  ReopenedEvent: "reopened",
  ReviewRequestedEvent: "requested",
  HeadRefForcePushedEvent: "pushed",
  ReadyForReviewEvent: "ready",
};

type EventsNode = {
  id: string;
  createdAt: string;
  updatedAt: string;
  state: Happening["pull"]["state"];
  closedAt: string | null;
  number: number;
  title: string;
  repository: { nameWithOwner: string };
  author: Actor;
  timelineItems: { nodes: Event[] };
};

const person = (actor: Actor | undefined, name?: string | null) => ({
  login: actor?.login ?? name ?? "ghost",
  avatar: actor?.avatarUrl ?? "",
  // A commit by a bot comes with no account, only its name.
  bot: actor?.__typename === "Bot" || Boolean((actor?.login ?? name)?.endsWith("[bot]")),
});

// The events of one pull request, its opening first, as the feed lists them.
function happeningsOf(node: EventsNode): Happening[] {
  const pull = {
    repository: node.repository.nameWithOwner,
    number: node.number,
    title: node.title,
    author: node.author?.login ?? "ghost",
    createdAt: node.createdAt,
    state: node.state,
    closedAt: node.closedAt,
  };
  const happenings: Happening[] = [{ id: node.id, kind: "opened", actor: person(node.author), at: node.createdAt, pull }];
  let pushing: Happening | undefined;
  for (const event of node.timelineItems.nodes.filter(Boolean)) {
    if (event.__typename === "PullRequestCommit" && event.commit) {
      const actor = person(event.commit.author?.user, event.commit.author?.name);
      // Commits one person pushed in a row are one line of the feed.
      if (pushing && pushing.actor.login === actor.login) {
        pushing.count = (pushing.count ?? 1) + 1;
        pushing.at = event.commit.committedDate;
        pushing.text = event.commit.messageHeadline;
      } else {
        pushing = {
          id: event.id,
          kind: "commits",
          actor,
          at: event.commit.committedDate,
          pull,
          count: 1,
          text: event.commit.messageHeadline,
        };
        happenings.push(pushing);
      }
      continue;
    }
    pushing = undefined;
    const kind = eventKinds[event.__typename];
    const at = event.createdAt ?? event.submittedAt;
    // A review that was started and not sent has no time yet.
    if (!kind || !at) continue;
    happenings.push({
      id: event.id,
      kind,
      actor: person(event.actor ?? event.author),
      at,
      pull,
      state: event.state,
      text:
        kind === "requested"
          ? (event.requestedReviewer?.login ?? event.requestedReviewer?.name)
          : event.bodyText?.trim().slice(0, 300) || undefined,
    });
  }
  // A merge also closes the pull request, which GitHub lists as a second event.
  const merged = happenings.some((item) => item.kind === "merged");
  return merged ? happenings.filter((item) => item.kind !== "closed") : happenings;
}

// Everything that happened on the pull requests of your organizations in the last 90 days, by anyone. Two more
// days are read, so the first of 13 whole weeks is whole too.
// GitHub's search gives at most 1,000 pull requests a query, and a page of 25 with their timelines takes some
// three seconds (a page of 100 makes it give up with Bad Gateway). So the range is cut into searches of two days
// of last update each, a pull request in exactly one of them, and a few of them are paged at once.
// `truncated` says a search held more than GitHub would give.
// A pull request that changes moves into the newest search and only leaves the older ones. So after a fetch of
// all of it, a refresh reads only what was updated since the last fetch began, an hour more for GitHub's search
// index to catch up, and puts it in place of the copies it had. Once a day it reads all again, to drop what you
// can no longer see. The newest search goes last, and the next refresh reads again what changed during a fetch.
// ponytail: one updated while its own search is paged shifts that search's later pages and can hide another pull
// request until the next fetch of all of it; with some 100 updates a day that is rare. Page by update time if it
// is not. Each pull request brings its newest 100 events of the range: page its timeline when one has more.
const ACTIVITY_DAYS = 92;
const WINDOW_DAYS = 2;
const AT_ONCE = 8;
const SEARCH_MAX = 1000;
const HOUR_MS = 3_600_000;
// Changed with what a pull request brings, so a refresh does not mix copies of two shapes.
const SHAPE = 1;
type Searched = { events: Happening[]; truncated: boolean; fetched: number; full: number; shape: number };
// GitHub's search takes moments to the second.
const stamp = (time: number) => `${new Date(time).toISOString().slice(0, 19)}Z`;
async function activityRaw(token: string, owners: string[], previous?: Searched): Promise<Searched> {
  const now = Date.now();
  const since = new Date(now - ACTIVITY_DAYS * DAY).toISOString();
  const whole = !previous || previous.shape !== SHAPE || now - previous.full > DAY;
  const from = whole ? Date.parse(since) : previous.fetched - HOUR_MS;
  const queries: string[] = [];
  for (let start = from; start < now; start += WINDOW_DAYS * DAY) {
    const end = start + WINDOW_DAYS * DAY;
    const fixed = `is:pr sort:updated-desc updated:${end < now ? `${stamp(start)}..${stamp(end)}` : `>=${stamp(start)}`}`;
    // Many organizations are searched in turns, as many at a time as fit in one query.
    queries.push(...scopes(owners, fixed).map((scope) => `${fixed} ${scope}`));
  }
  const found: { nodes: EventsNode[]; truncated: boolean }[] = [];
  const stop = new AbortController();
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let query = queries.shift(); query; query = queries.shift()) {
        try {
          found.push(await activitySearch(token, query, since, stop.signal));
        } catch (error) {
          // One failed search fails the whole range, so the others stop asking.
          queries.length = 0;
          stop.abort();
          throw error;
        }
      }
    }),
  );
  // Two searches meet on the second between them, and one updated during the fetch can be in two: the newer copy.
  const nodes = unique(found.flatMap((search) => search.nodes).toSorted((a, b) => a.updatedAt.localeCompare(b.updatedAt)));
  return {
    events: mergeEvents(whole ? [] : previous.events, nodes.flatMap(happeningsOf), since),
    truncated: found.some((search) => search.truncated) || (!whole && previous.truncated),
    fetched: now,
    full: whole ? now : previous.full,
    shape: SHAPE,
  };
}

async function activitySearch(token: string, query: string, since: string, stop: AbortSignal) {
  const nodes: EventsNode[] = [];
  let after = "";
  for (let page = 0; page < SEARCH_MAX / 25 && !stop.aborted; page++) {
    const data = await retried(() =>
      graphql(
        token,
        `{ pulls: search(type: ISSUE, first: 25, ${after} query: "${query}") {
      issueCount pageInfo { hasNextPage endCursor }
      nodes {
        ... on PullRequest {
          id createdAt updatedAt state closedAt number title repository { nameWithOwner } author { __typename login avatarUrl }
          timelineItems(since: "${since}", last: 100, itemTypes: [PULL_REQUEST_COMMIT, ISSUE_COMMENT, PULL_REQUEST_REVIEW, MERGED_EVENT, CLOSED_EVENT, REOPENED_EVENT, REVIEW_REQUESTED_EVENT, HEAD_REF_FORCE_PUSHED_EVENT, READY_FOR_REVIEW_EVENT]) {
            nodes {
              __typename
              ... on PullRequestCommit { id commit { messageHeadline committedDate author { name user { __typename login avatarUrl } } } }
              ... on IssueComment { id createdAt bodyText author { __typename login avatarUrl } }
              ... on PullRequestReview { id submittedAt state bodyText author { __typename login avatarUrl } }
              ... on MergedEvent { id createdAt actor { __typename login avatarUrl } }
              ... on ClosedEvent { id createdAt actor { __typename login avatarUrl } }
              ... on ReopenedEvent { id createdAt actor { __typename login avatarUrl } }
              ... on ReviewRequestedEvent { id createdAt actor { __typename login avatarUrl } requestedReviewer { ... on User { login } ... on Team { name } } }
              ... on HeadRefForcePushedEvent { id createdAt actor { __typename login avatarUrl } }
              ... on ReadyForReviewEvent { id createdAt actor { __typename login avatarUrl } }
            }
          }
        }
      }
        } }`,
      ),
    );
    nodes.push(
      ...(data.pulls.nodes as (EventsNode | null)[]).filter((item): item is EventsNode => Boolean(item?.number)),
    );
    if (!data.pulls.pageInfo.hasNextPage) return { nodes, truncated: data.pulls.issueCount > SEARCH_MAX };
    after = `after: "${data.pulls.pageInfo.endCursor}",`;
  }
  return { nodes, truncated: true };
}

type ChangedFile = { path: string; status: string; additions: number; deletions: number; patch?: string };
// `time` is when, to put them in order; `at` says it in words.
type Review = { id: string; author: Owner; state: string; body: string; at: string; time: string; url: string };
// A comment on a pull request: in its conversation, or in a thread on a line.
type Remark = { author: Owner; body: string; at: string; time: string; url: string };
type TimelineEvent = { text: string; actor: Owner; at: string; time: string };
type Commit = { sha: string; headline: string; at: string; time: string; url: string; author: Owner };
// `review`: the review its first comment was left with, which GitHub shows it under.
// `start`: the first line of a comment on several lines. `hunk`: the diff GitHub shows above the thread.
type Thread = {
  path: string;
  line: number | null;
  start: number | null;
  hunk?: string;
  resolved: boolean;
  resolvedBy?: string;
  outdated: boolean;
  review?: string;
  comments: Remark[];
};
type Written = {
  body: string;
  createdAt: string;
  url: string;
  author: { login: string; avatarUrl: string } | null;
  pullRequestReview?: { id: string } | null;
};
const remark = (comment: Written): Remark => ({
  author: { login: comment.author?.login ?? "ghost", avatar: comment.author?.avatarUrl ?? "" },
  body: comment.body,
  at: ago(comment.createdAt),
  time: comment.createdAt,
  url: comment.url,
});
type Timeline = {
  __typename: string;
  createdAt: string;
  actor: { login: string; avatarUrl: string } | null;
  beforeCommit?: { abbreviatedOid: string } | null;
  afterCommit?: { abbreviatedOid: string } | null;
  mergeRefName?: string;
  commit?: { abbreviatedOid: string } | null;
  requestedReviewer?: { login?: string; name?: string } | null;
  label?: { name: string };
  previousTitle?: string;
  currentTitle?: string;
  previousRefName?: string;
  currentRefName?: string;
};
const said = (item: Timeline) =>
  ({
    HeadRefForcePushedEvent: `force-pushed ${item.beforeCommit?.abbreviatedOid ?? "?"} → ${item.afterCommit?.abbreviatedOid ?? "?"}`,
    MergedEvent: `merged ${item.commit?.abbreviatedOid ?? ""} into ${item.mergeRefName ?? ""}`,
    ClosedEvent: "closed the pull request",
    ReopenedEvent: "reopened the pull request",
    ReadyForReviewEvent: "marked it ready for review",
    ConvertToDraftEvent: "made it a draft",
    ReviewRequestedEvent: `asked ${item.requestedReviewer?.login ?? item.requestedReviewer?.name ?? "someone"} for a review`,
    ReviewDismissedEvent: "dismissed a review",
    LabeledEvent: `added the label ${item.label?.name}`,
    UnlabeledEvent: `removed the label ${item.label?.name}`,
    RenamedTitleEvent: `renamed it from “${item.previousTitle}” to “${item.currentTitle}”`,
    BaseRefChangedEvent: `changed the base from ${item.previousRefName} to ${item.currentRefName}`,
  })[item.__typename];

async function pull(token: string, owner: string, repository: string, number: number) {
  "use cache";
  // Never older than five minutes: a review is written against the head commit and the diff shown here.
  cacheLife({ stale: 0, revalidate: 60, expire: 300 });
  cacheTag(TAG, pullTag(owner, repository, number));
  return freshPull(token, owner, repository, number);
}

// Straight from GitHub. The watcher uses it: it runs outside a request, where nothing can be cached.
// Who can be @mentioned in a repository, narrowed by GitHub to logins and names that match.
async function peopleRaw(token: string, owner: string, repository: string, query: string) {
  const data = await graphql(
    token,
    `{ repository(owner: "${owner}", name: "${repository}") {
      mentionableUsers(first: 8, query: ${JSON.stringify(query)}) { nodes { login name avatarUrl(size: 40) } }
    } }`,
  );
  return data.repository.mentionableUsers.nodes as { login: string; name: string | null; avatarUrl: string }[];
}

async function freshPull(token: string, owner: string, repository: string, number: number) {
  const [data, changed] = await Promise.all([
    graphql(
      token,
      `{ repository(owner: "${owner}", name: "${repository}") { pullRequest(number: ${number}) {
        title url body state isDraft createdAt reviewDecision mergeable additions deletions changedFiles
        baseRefName headRefName headRefOid
        reviewRequests(first: 20) { nodes { requestedReviewer {
          ... on User { login avatarUrl } ... on Bot { login avatarUrl } ... on Team { name avatarUrl }
        } } }
        latestOpinionatedReviews(first: 20) { nodes { state author { login avatarUrl } } }
        writers: latestOpinionatedReviews(first: 20, writersOnly: true) { nodes { state } }
        assignees(first: 10) { nodes { login avatarUrl } }
        labels(first: 20) { nodes { name } }
        author { login avatarUrl }
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
        reviews(last: 30) { nodes { id state body submittedAt url author { login avatarUrl } } }
        timelineItems(last: 60, itemTypes: [HEAD_REF_FORCE_PUSHED_EVENT, MERGED_EVENT, CLOSED_EVENT, REOPENED_EVENT,
          READY_FOR_REVIEW_EVENT, CONVERT_TO_DRAFT_EVENT, REVIEW_REQUESTED_EVENT, REVIEW_DISMISSED_EVENT,
          LABELED_EVENT, UNLABELED_EVENT, RENAMED_TITLE_EVENT, BASE_REF_CHANGED_EVENT]) { nodes {
          __typename
          ... on HeadRefForcePushedEvent { createdAt actor { login avatarUrl } beforeCommit { abbreviatedOid } afterCommit { abbreviatedOid } }
          ... on MergedEvent { createdAt actor { login avatarUrl } mergeRefName commit { abbreviatedOid } }
          ... on ClosedEvent { createdAt actor { login avatarUrl } }
          ... on ReopenedEvent { createdAt actor { login avatarUrl } }
          ... on ReadyForReviewEvent { createdAt actor { login avatarUrl } }
          ... on ConvertToDraftEvent { createdAt actor { login avatarUrl } }
          ... on ReviewRequestedEvent { createdAt actor { login avatarUrl }
            requestedReviewer { ... on User { login } ... on Bot { login } ... on Team { name } } }
          ... on ReviewDismissedEvent { createdAt actor { login avatarUrl } }
          ... on LabeledEvent { createdAt actor { login avatarUrl } label { name } }
          ... on UnlabeledEvent { createdAt actor { login avatarUrl } label { name } }
          ... on RenamedTitleEvent { createdAt actor { login avatarUrl } previousTitle currentTitle }
          ... on BaseRefChangedEvent { createdAt actor { login avatarUrl } previousRefName currentRefName }
        } }
        reviewThreads(first: 100) { nodes { isResolved isOutdated path line originalLine startLine originalStartLine
          resolvedBy { login }
          comments(first: 30) { nodes { body createdAt url diffHunk author { login avatarUrl } pullRequestReview { id } } } } }
        comments(last: 30) { nodes { body createdAt url author { login avatarUrl } } }
        history: commits(last: 50) { nodes { commit { oid message committedDate url
          authors(first: 1) { nodes { name avatarUrl user { login avatarUrl } } } } } }
      }
      labels(first: 100) { nodes { name } }
      assignableUsers(first: 100) { nodes { login avatarUrl } }
      } }`,
    ),
    // ponytail: the first 100 files. Follow the Link header when a pull request has more.
    fetch(`https://api.github.com/repos/${owner}/${repository}/pulls/${number}/files?per_page=100`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    }).then((response) => {
      // A pull request that does not exist: the other request says so, and the page answers 404.
      if (response.ok || response.status === 404) return response.ok ? response.json() : [];
      throw new Error(`GitHub answered ${response.status} for the changed files.`);
    }),
  ]);
  const node = data.repository?.pullRequest;
  if (!node) return null;

  const person = (author: { login: string; avatarUrl: string } | null): Owner => ({
    login: author?.login ?? "ghost",
    avatar: author?.avatarUrl ?? "",
  });
  return {
    title: node.title as string,
    url: node.url as string,
    body: node.body as string,
    verdict: verdictOf(node),
    checks: checkStates[node.commits.nodes[0]?.commit.statusCheckRollup?.state ?? ""] ?? "none",
    // Unknown until GitHub has worked it out, as after a push to either branch.
    conflict: node.mergeable === "MERGEABLE" ? false : node.mergeable === "CONFLICTING" ? true : null,
    author: person(node.author),
    base: node.baseRefName as string,
    head: node.headRefName as string,
    commit: (node.headRefOid as string).slice(0, 7),
    sha: node.headRefOid as string,
    reviewers: reviewersOf(node),
    assignees: (node.assignees.nodes as { login: string; avatarUrl: string }[]).map(person),
    labels: (node.labels.nodes as { name: string }[]).map((label) => label.name),
    allLabels: (data.repository.labels.nodes as { name: string }[]).map((label) => label.name),
    people: (data.repository.assignableUsers.nodes as { login: string; avatarUrl: string }[]).map(person),
    additions: node.additions as number,
    deletions: node.deletions as number,
    changedFiles: node.changedFiles as number,
    opened: ago(node.createdAt),
    reviews: (
      node.reviews.nodes as { id: string; state: string; body: string; submittedAt: string; url: string; author: null }[]
    )
      .filter((review) => review.state !== "PENDING")
      .map<Review>((review) => ({
        id: review.id,
        author: person(review.author),
        state: review.state,
        body: review.body,
        at: ago(review.submittedAt),
        time: review.submittedAt,
        url: review.url,
      })),
    threads: (
      node.reviewThreads.nodes as {
        isResolved: boolean;
        isOutdated: boolean;
        path: string;
        line: number | null;
        originalLine: number | null;
        startLine: number | null;
        originalStartLine: number | null;
        resolvedBy: { login: string } | null;
        comments: { nodes: (Written & { diffHunk: string })[] };
      }[]
    ).map<Thread>((thread) => ({
      path: thread.path,
      line: thread.line ?? thread.originalLine,
      start: thread.startLine ?? thread.originalStartLine,
      hunk: thread.comments.nodes[0]?.diffHunk,
      resolvedBy: thread.resolvedBy?.login,
      resolved: thread.isResolved,
      outdated: thread.isOutdated,
      review: thread.comments.nodes[0]?.pullRequestReview?.id,
      comments: thread.comments.nodes.map(remark),
    })),
    comments: (node.comments.nodes as Written[]).map(remark),
    events: (node.timelineItems.nodes as Timeline[]).flatMap<TimelineEvent>((item, index, all) => {
      const text = said(item);
      // A merge closes the pull request too, and GitHub shows it once.
      const merge = item.__typename === "ClosedEvent" && all[index - 1]?.__typename === "MergedEvent";
      return text && !merge ? [{ text, actor: person(item.actor), at: ago(item.createdAt), time: item.createdAt }] : [];
    }),
    commits: (
      node.history.nodes as {
        commit: {
          oid: string;
          message: string;
          committedDate: string;
          url: string;
          authors: { nodes: { name: string; avatarUrl: string; user: { login: string; avatarUrl: string } | null }[] };
        };
      }[]
    ).map<Commit>(({ commit }) => {
      const author = commit.authors.nodes[0];
      return {
        sha: commit.oid,
        headline: commit.message.split("\n")[0],
        at: ago(commit.committedDate),
        time: commit.committedDate,
        url: commit.url,
        // An author without a GitHub account is shown by the name in the commit.
        author: author?.user ? person(author.user) : { login: author?.name ?? "unknown", avatar: author?.avatarUrl ?? "" },
      };
    }),
    files: (
      changed as { filename: string; status: string; additions: number; deletions: number; patch?: string }[]
    ).map<ChangedFile>((file) => ({
      path: file.filename,
      status: file.status,
      additions: file.additions,
      deletions: file.deletions,
      patch: file.patch,
    })),
  };
}

// What was pushed after a commit: the commits and the diff from that commit to the head. `from` may be the
// short form of a commit. After a rebase GitHub compares from where the two histories part.
// Not cached: it runs when you press a button, and a cache would swap its error text in a production build.
async function since(token: string, owner: string, repository: string, from: string, to: string) {
  const response = await fetch(`https://api.github.com/repos/${owner}/${repository}/compare/${from}...${to}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  });
  if (!response.ok)
    throw new Error(
      response.status === 404
        ? "GitHub no longer has the commit of the review, likely after a force push."
        : `GitHub answered ${response.status} for the comparison.`,
    );
  const data = (await response.json()) as {
    commits: { sha: string; commit: { message: string; author: { name: string; date: string } | null } }[];
    files?: { filename: string; status: string; additions: number; deletions: number; patch?: string }[];
  };
  return {
    commits: data.commits.map((item) => ({
      sha: item.sha.slice(0, 7),
      title: item.commit.message.split("\n")[0],
      author: item.commit.author?.name ?? "unknown",
      at: ago(item.commit.author?.date ?? new Date().toISOString()),
    })),
    files: (data.files ?? []).map<ChangedFile>((file) => ({
      path: file.filename,
      status: file.status,
      additions: file.additions,
      deletions: file.deletions,
      patch: file.patch,
    })),
  };
}

// A call to GitHub's REST API under /repos. A refusal throws with what GitHub said.
async function rest(token: string, path: string, init: RequestInit = {}) {
  const response = await fetch(`https://api.github.com/repos/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const details = (body.errors ?? []).map((error: unknown) =>
      typeof error === "string" ? error : JSON.stringify(error),
    );
    const error = new Error(`GitHub: ${[body.message ?? response.statusText, ...details].join(" ")}`);
    throw Object.assign(error, { status: response.status });
  }
  return body;
}

async function amend(
  token: string,
  pull: { owner: string; repository: string; number: number },
  kind: "reviewer" | "label" | "assignee",
  value: string,
  on: boolean,
) {
  const [path, body] = {
    reviewer: [`/pulls/${pull.number}/requested_reviewers`, { reviewers: [value] }],
    assignee: [`/issues/${pull.number}/assignees`, { assignees: [value] }],
    label: on
      ? [`/issues/${pull.number}/labels`, { labels: [value] }]
      : [`/issues/${pull.number}/labels/${encodeURIComponent(value)}`, undefined],
  }[kind] as [string, object | undefined];
  await rest(token, `${pull.owner}/${pull.repository}${path}`, {
    method: on ? "POST" : "DELETE",
    body: body && JSON.stringify(body),
  });
}

// Your own open pull request: to draft, back to ready for review, or closed. Refuses one that is not yours.
async function setState(
  token: string,
  pull: { owner: string; repository: string; number: number },
  to: "draft" | "ready" | "closed",
) {
  const path = `${pull.owner}/${pull.repository}/pulls/${pull.number}`;
  const now = (await rest(token, path, { cache: "no-store" })) as { node_id: string; user: { login: string } };
  if (now.user.login !== (await viewer(token)).login) throw new Error("This pull request is not yours.");
  if (to === "closed") return void (await rest(token, path, { method: "PATCH", body: '{"state":"closed"}' }));
  if (!/^[\w=-]+$/.test(now.node_id)) throw new Error("GitHub: unexpected id.");
  const change = to === "draft" ? "convertPullRequestToDraft" : "markPullRequestReadyForReview";
  await graphql(token, `mutation { ${change}(input: { pullRequestId: "${now.node_id}" }) { clientMutationId } }`);
}

// Your own pull request, merged at the commit you saw, the way its repository allows: squash first, then a
// merge commit, then rebase. GitHub refuses one its rules hold back, and says why.
async function merge(token: string, pull: { owner: string; repository: string; number: number }, sha: string) {
  const path = `${pull.owner}/${pull.repository}/pulls/${pull.number}`;
  // GraphQL tells every reader which methods are allowed. REST tells only those who may change the settings.
  const [now, { repository }] = await Promise.all([
    rest(token, path, { cache: "no-store" }) as Promise<{ user: { login: string } }>,
    graphql(
      token,
      `{ repository(owner: ${JSON.stringify(pull.owner)}, name: ${JSON.stringify(pull.repository)}) {
        squashMergeAllowed mergeCommitAllowed rebaseMergeAllowed viewerDefaultMergeMethod } }`,
    ),
  ]);
  if (now.user.login !== (await viewer(token)).login) throw new Error("This pull request is not yours.");
  const preferred = repository.viewerDefaultMergeMethod.toLowerCase();
  const methods = (
    [
      ["squash", repository.squashMergeAllowed],
      ["merge", repository.mergeCommitAllowed],
      ["rebase", repository.rebaseMergeAllowed],
    ] as const
  )
    .flatMap(([method, allowed]) => (allowed ? [method] : []))
    // The one GitHub's own button would offer you first: the last you used there, or the repository's default.
    .toSorted((a, b) => Number(b === preferred) - Number(a === preferred));
  // A branch rule can allow fewer methods than the repository: the next one is tried when GitHub refuses one for
  // that. Any other failure stops, so a pull request is never merged another way than the one that failed.
  for (const [index, method] of methods.entries())
    try {
      const body = JSON.stringify({ merge_method: method, sha });
      return void (await rest(token, `${path}/merge`, { method: "PUT", body }));
    } catch (error) {
      const status = (error as { status?: number }).status;
      const refused = status === 405 && /not allowed|rule violation/i.test(String(error));
      if (!refused || index === methods.length - 1) throw error;
    }
  throw new Error("The repository allows no way to merge.");
}

async function submit(
  token: string,
  pull: { owner: string; repository: string; number: number },
  review: {
    commit: string;
    event: "APPROVE" | "REQUEST_CHANGES" | "COMMENT";
    body: string;
    comments: { path: string; line: number; side: "LEFT" | "RIGHT"; body: string }[];
  },
) {
  const answer = await rest(token, `${pull.owner}/${pull.repository}/pulls/${pull.number}/reviews`, {
    method: "POST",
    body: JSON.stringify({
      commit_id: review.commit,
      event: review.event,
      body: review.body,
      comments: review.comments,
    }),
  });
  return answer.html_url as string;
}

// The title and verdict of each pull request, as "owner/repository#number", in one request.
async function headsRaw(
  token: string,
  pulls: string[],
): Promise<Record<string, { title: string; verdict: Verdict; sha: string }>> {
  if (!pulls.length) return {};
  const data = await graphql(
    token,
    `{ ${pulls
      .map((pull, index) => {
        const { owner, repository, number } = pullOf(pull)!;
        return `p${index}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repository)}) { pullRequest(number: ${number}) { title state isDraft reviewDecision headRefOid writers: latestOpinionatedReviews(first: 20, writersOnly: true) { nodes { state } } } }`;
      })
      .join("\n")} }`,
  );
  return Object.fromEntries(
    pulls.flatMap((pull, index) => {
      const node = data[`p${index}`]?.pullRequest;
      return node ? [[pull, { title: node.title, verdict: verdictOf(node), sha: node.headRefOid as string }]] : [];
    }),
  );
}

async function numbersRaw(token: string, owners: string[]) {
  const scope = owners.map((owner) => `user:${owner}`).join(" ");
  const since = `created:>=${day(Date.now() - DAYS * DAY)}`;
  const data = await graphql(
    token,
    `{ ${categories.map((category, index) => `c${index}: search(type: ISSUE, first: 1, query: "is:pr ${category.filter} ${since} ${scope}") { issueCount }`).join("\n")} }`,
  );
  return {
    categories: categories.map<Category>((category, index) => ({
      label: category.label,
      swatch: category.swatch,
      count: data[`c${index}`].issueCount as number,
    })),
  };
}

// Every read above comes in two: the fetch itself, and the one the pages call, which keeps the answer in the
// database (lib/kept.ts), for `ttl` seconds as fresh.
// Per account, told by its token: after `gh auth switch` the answers of the other one do not fit.
const keyOf = (name: string, personal: string, args: unknown[]) =>
  `${name}:${createHash("sha256").update(personal).digest("hex").slice(0, 8)}:${JSON.stringify(args)}`;
function stored<A extends unknown[], T>(
  name: string,
  ttl: number | ((...args: A) => number),
  raw: (token: string, ...args: A) => Promise<T>,
  wait = false,
  newest?: (token: string, ...args: A) => Promise<string>,
  every?: number,
) {
  return (personal: string, ...args: A) =>
    kept(
      keyOf(name, personal, args),
      typeof ttl === "number" ? ttl : ttl(...args),
      () => raw(personal, ...args),
      wait,
      newest && (() => newest(personal, ...args)),
      every,
    );
}

const HOUR = 3600;
const viewer = stored("viewer", HOUR, viewerRaw);
// A week more than five weeks back hardly changes, and the year costs about 60 requests.
const week = stored(
  "week",
  (_scope, _index, current) => (current ? 300 : 7 * 24 * HOUR),
  (personal: string, scope: string, index: number, current: boolean) => (void current, weekRaw(personal, scope, index)),
  // The calendar is built from the weeks, so an old week would make an old calendar that counts as new.
  true,
);
const calendar = stored("calendar", 300, calendarRaw);
// The newest update and the count of each search, in one request: an answer built from the same searches
// is unchanged for as long as this is.
async function newest(token: string, searches: string[]) {
  const data = await graphql(
    token,
    `{ ${searches
      .map(
        (search, index) =>
          `s${index}: search(type: ISSUE, first: 1, query: ${JSON.stringify(`is:pr sort:updated-desc ${search}`)}) { issueCount nodes { ... on PullRequest { updatedAt } } }`,
      )
      .join(" ")} }`,
  );
  return JSON.stringify(Object.values(data));
}
const viewsNewest = (token: string, owners: string[], everywhere: boolean) => {
  const scope = owners.map((owner) => `user:${owner}`).join(" ");
  return newest(
    token,
    views.map((view) => `${view.filter} ${everywhere && view.filter ? "" : scope}`),
  );
};
// The lists ask every 15 seconds whether anything changed, and are fetched in full when something did, and
// anyway every minute: a finished check or a new conflict does not update a pull request. The counts, at some
// 30 searches, keep to every five minutes.
const pullViews = stored("views", 15, pullViewsRaw, false, viewsNewest, 60);
const openedOn = stored("opened", 120, openedOnRaw);
const choices = stored("choices", HOUR, choicesRaw);
// As `stored` does, with the answer it replaces given to the fetch.
const activity = (personal: string, owners: string[]) =>
  kept(keyOf("activity-searches", personal, [owners]), 600, (previous?: Searched) =>
    activityRaw(personal, owners, previous),
  );
const numbers = stored("numbers", 300, numbersRaw);

// The owner GitHub listed for this token that `org` names, in any case: a link from a pull request page carries
// the owner as its address spells it. Only these owners reach a search query.
const ownerOf = (logins: string[], org: unknown) =>
  typeof org === "string" ? logins.find((login) => login.toLowerCase() === org.toLowerCase()) : undefined;

// The activity of one of your organizations, or of all of them.
async function orgActivity(personal: string, org?: string) {
  const me = await viewer(personal);
  const logins = me.owners.map((owner) => owner.login);
  const picked = ownerOf(logins, org);
  return {
    me: me.login,
    where: picked || "your organizations",
    ...(await activity(personal, picked ? [picked] : logins)),
  };
}
const heads = stored("heads", 120, headsRaw);
const people = stored("people", HOUR, peopleRaw);

export {
  graphql,
  rest,
  stored,
  orgActivity,
  ownerOf,
  fileLines,
  TAG,
  amend,
  merge,
  calendar,
  choices,
  explain,
  freshPull,
  list,
  pull,
  pullTag,
  setState,
  submit,
  numbers,
  heads,
  openedOn,
  people,
  pullViews,
  reviewersOf,
  since,
  token,
  viewer,
};
export type {
  Category,
  Day,
  Checks,
  Happening,
  Owner,
  PullRequest,
  Stat,
  Verdict,
  View,
  ChangedFile,
  Commit,
  TimelineEvent,
  Review,
  Reviewer,
  Remark,
  Thread,
};
