import "server-only";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cacheLife, cacheTag } from "next/cache";
import { kept } from "@/lib/kept";

type Owner = { login: string; avatar: string };
type Verdict = "merged" | "closed" | "draft" | "approved" | "changes" | "required" | "none";
type Checks = "passing" | "failing" | "pending" | "none";

type PullRequest = {
  id: string;
  number: number;
  title: string;
  url: string;
  repository: string;
  author: Owner;
  // The people still asked for a review. GitHub drops one from here once they have reviewed.
  reviewers: Owner[];
  // Somebody has reviewed it.
  reviewed: boolean;
  verdict: Verdict;
  checks: Checks;
  threads: number;
  unresolved: number;
  // GitHub cannot merge it as it is.
  conflict: boolean;
  updated: string;
  updatedAt: string;
  createdAt: string;
  // What the local agent has done with it. Filled in per request, from this machine's database.
  agent?: "working" | "reviewed" | "sent";
};

type View = { id: string; label: string; rows: PullRequest[]; total: number };

type Stat = { label: string; value: string; delta?: string; note: string; trend?: number[] };
type Category = { label: string; count: number; swatch: string };

// Pull requests opened on one day, counted per outcome in the order of the categories.
type Day = { date: string; counts: number[] };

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
  repository: { nameWithOwner: string };
  author: { login: string; avatarUrl: string } | null;
  reviewRequests: { nodes: { requestedReviewer: { login?: string; name?: string; avatarUrl?: string } | null }[] };
  reviews: { totalCount: number };
  reviewThreads: { totalCount: number; nodes: { isResolved: boolean }[] };
  commits: { nodes: { commit: { statusCheckRollup: { state: string } | null } }[] };
};

const WEEKS = 12;
const BATCH = 5;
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

// The token of whoever runs the app: GITHUB_TOKEN, or else a signed-in GitHub CLI. With sign-in through a
// GitHub App the visitor is someone else, so there is none, even when GITHUB_TOKEN was left set.
function token() {
  if (process.env.AUTH_GITHUB_ID) return undefined;
  const fromEnv = process.env.GITHUB_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  if (Date.now() - cli.at < 60_000) return cli.token || undefined;
  cli = { token: "", at: Date.now() };
  try {
    cli.token = execFileSync("gh", ["auth", "token"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
    }).trim();
  } catch {
    // No GitHub CLI, or not signed in. The page says how to fix it.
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
    throw new Error(`GitHub: ${body.errors?.[0]?.message ?? body.message ?? response.statusText}`);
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
const count = (value: number) => value.toLocaleString("en-US");
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function ago(iso: string) {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 60) return `${Math.max(minutes, 1)}m ago`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 60 / 24)}d ago`;
}

function change(trend: number[]) {
  const [before, now] = [sum(trend.slice(-8, -4)), sum(trend.slice(-4))];
  if (!before) return undefined;
  const percent = Math.round(((now - before) / before) * 100);
  return `${percent < 0 ? "−" : "+"}${Math.abs(percent)}%`;
}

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

const verdictOf = (node: { state: string; isDraft: boolean; reviewDecision: string | null }): Verdict =>
  node.state === "MERGED"
    ? "merged"
    : node.state === "CLOSED"
      ? "closed"
      : node.isDraft
        ? "draft"
        : (reviewStates[node.reviewDecision ?? ""] ?? "none");

async function list(token: string, filter: string, first: number) {
  const data = await graphql(
    token,
    `{
      pulls: search(type: ISSUE, first: ${first}, query: "is:pr sort:updated-desc ${filter}") {
        issueCount
        nodes {
          ... on PullRequest {
            id number title url state isDraft updatedAt createdAt reviewDecision mergeable
            repository { nameWithOwner }
            author { login avatarUrl }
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
            reviews(first: 1) { totalCount }
            reviewThreads(first: 100) { totalCount nodes { isResolved } }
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
      author: { login: node.author?.login ?? "ghost", avatar: node.author?.avatarUrl ?? "" },
      verdict: verdictOf(node),
      checks: checkStates[node.commits.nodes[0]?.commit.statusCheckRollup?.state ?? ""] ?? "none",
      // A team GitHub hides from this token comes back as null.
      reviewers: node.reviewRequests.nodes.flatMap(({ requestedReviewer: reviewer }) =>
        reviewer ? [{ login: reviewer.login ?? reviewer.name ?? "team", avatar: reviewer.avatarUrl ?? "" }] : [],
      ),
      threads: node.reviewThreads.totalCount,
      // ponytail: counted in the first 100 threads. Page through them when a pull request has more.
      unresolved: node.reviewThreads.nodes.filter((thread) => !thread.isResolved).length,
      conflict: node.mergeable === "CONFLICTING",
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

// Something that happened on a pull request you are part of.
type Happening = {
  id: string;
  kind: "commits" | "comment" | "review" | "merged" | "closed" | "reopened" | "requested" | "pushed" | "ready";
  actor: Owner & { bot: boolean };
  at: string;
  pull: { repository: string; number: number; title: string; author: string };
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

// The last two weeks on the pull requests you opened, review, are assigned to or commented on.
// ponytail: the 30 most recently updated pull requests and the last 50 events of each, so a busy pull
// request shows fewer of its older days. Page through both
// when someone is part of more than that.
async function feedRaw(token: string, owners: string[], everywhere: boolean): Promise<Happening[]> {
  const scope = everywhere ? "" : owners.map((owner) => `user:${owner}`).join(" ");
  const data = await graphql(
    token,
    `{
      pulls: search(type: ISSUE, first: 30, query: "is:pr involves:@me sort:updated-desc updated:>=${day(Date.now() - 14 * DAY)} ${scope}") {
        nodes {
          ... on PullRequest {
            number title repository { nameWithOwner } author { login }
            timelineItems(last: 50, itemTypes: [PULL_REQUEST_COMMIT, ISSUE_COMMENT, PULL_REQUEST_REVIEW, MERGED_EVENT, CLOSED_EVENT, REOPENED_EVENT, REVIEW_REQUESTED_EVENT, HEAD_REF_FORCE_PUSHED_EVENT, READY_FOR_REVIEW_EVENT]) {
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
      }
    }`,
  );

  const person = (actor: Actor | undefined, name?: string | null) => ({
    login: actor?.login ?? name ?? "ghost",
    avatar: actor?.avatarUrl ?? "",
    // A commit by a bot comes with no account, only its name.
    bot: actor?.__typename === "Bot" || Boolean((actor?.login ?? name)?.endsWith("[bot]")),
  });
  const happenings: Happening[] = [];
  type Node = {
    number: number;
    title: string;
    repository: { nameWithOwner: string };
    author: Actor;
    timelineItems: { nodes: Event[] };
  };
  for (const node of (data.pulls.nodes as (Node | null)[]).filter((item): item is Node => Boolean(item?.number))) {
    const pull = {
      repository: node.repository.nameWithOwner,
      number: node.number,
      title: node.title,
      author: node.author?.login ?? "ghost",
    };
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
          pushing = { id: event.id, kind: "commits", actor, at: event.commit.committedDate, pull, count: 1 };
          pushing.text = event.commit.messageHeadline;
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
  }
  // A merge also closes the pull request, which GitHub lists as a second event.
  const merged = new Set(happenings.filter((item) => item.kind === "merged").map((item) => item.pull));
  // A pull request touched this fortnight brings its older events along. They are not part of the feed.
  const since = new Date(Date.now() - 14 * DAY).toISOString();
  return happenings
    .filter((item) => item.at >= since && (item.kind !== "closed" || !merged.has(item.pull)))
    .toSorted((a, b) => b.at.localeCompare(a.at))
    .slice(0, 200);
}

type ChangedFile = { path: string; status: string; additions: number; deletions: number; patch?: string };
// `time` is when, to put them in order; `at` says it in words.
type Review = { id: string; author: Owner; state: string; body: string; at: string; time: string };
// A comment on a pull request: in its conversation, or in a thread on a line.
type Remark = { author: Owner; body: string; at: string; time: string; url: string };
// `review`: the review its first comment was left with, which GitHub shows it under.
type Thread = {
  path: string;
  line: number | null;
  resolved: boolean;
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
type Reviewer = Owner & { state: string };

async function pull(token: string, owner: string, repository: string, number: number) {
  "use cache";
  // Never older than five minutes: a review is written against the head commit and the diff shown here.
  cacheLife({ stale: 0, revalidate: 60, expire: 300 });
  cacheTag(TAG, pullTag(owner, repository, number));
  return freshPull(token, owner, repository, number);
}

// Straight from GitHub. The watcher uses it: it runs outside a request, where nothing can be cached.
async function freshPull(token: string, owner: string, repository: string, number: number) {
  const [data, changed] = await Promise.all([
    graphql(
      token,
      `{ repository(owner: "${owner}", name: "${repository}") { pullRequest(number: ${number}) {
        title url body state isDraft createdAt reviewDecision additions deletions changedFiles
        baseRefName headRefName headRefOid
        reviewRequests(first: 20) { nodes { requestedReviewer {
          ... on User { login avatarUrl } ... on Bot { login avatarUrl } ... on Team { name avatarUrl }
        } } }
        latestOpinionatedReviews(first: 20) { nodes { state author { login avatarUrl } } }
        assignees(first: 10) { nodes { login avatarUrl } }
        labels(first: 20) { nodes { name } }
        author { login avatarUrl }
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
        reviews(last: 30) { nodes { id state body submittedAt author { login avatarUrl } } }
        reviewThreads(first: 100) { nodes { isResolved isOutdated path line originalLine
          comments(first: 30) { nodes { body createdAt url author { login avatarUrl } pullRequestReview { id } } } } }
        comments(last: 30) { nodes { body createdAt url author { login avatarUrl } } }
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
    author: person(node.author),
    base: node.baseRefName as string,
    head: node.headRefName as string,
    commit: (node.headRefOid as string).slice(0, 7),
    sha: node.headRefOid as string,
    // Who was asked and has not answered, then the latest answer of each who has.
    reviewers: [
      ...(
        node.reviewRequests.nodes as {
          requestedReviewer: { login?: string; name?: string; avatarUrl?: string } | null;
        }[]
      ).flatMap(({ requestedReviewer: reviewer }) =>
        reviewer
          ? [{ login: reviewer.login ?? reviewer.name ?? "team", avatar: reviewer.avatarUrl ?? "", state: "PENDING" }]
          : [],
      ),
      ...(
        node.latestOpinionatedReviews.nodes as { state: string; author: { login: string; avatarUrl: string } | null }[]
      ).map((review) => ({ ...person(review.author), state: review.state })),
    ].filter(
      (reviewer, index, all) => all.findIndex((other) => other.login === reviewer.login) === index,
    ) as Reviewer[],
    assignees: (node.assignees.nodes as { login: string; avatarUrl: string }[]).map(person),
    labels: (node.labels.nodes as { name: string }[]).map((label) => label.name),
    allLabels: (data.repository.labels.nodes as { name: string }[]).map((label) => label.name),
    people: (data.repository.assignableUsers.nodes as { login: string; avatarUrl: string }[]).map(person),
    additions: node.additions as number,
    deletions: node.deletions as number,
    changedFiles: node.changedFiles as number,
    opened: ago(node.createdAt),
    reviews: (node.reviews.nodes as { id: string; state: string; body: string; submittedAt: string; author: null }[])
      .filter((review) => review.state !== "PENDING")
      .map<Review>((review) => ({
        id: review.id,
        author: person(review.author),
        state: review.state,
        body: review.body,
        at: ago(review.submittedAt),
        time: review.submittedAt,
      })),
    threads: (
      node.reviewThreads.nodes as {
        isResolved: boolean;
        isOutdated: boolean;
        path: string;
        line: number | null;
        originalLine: number | null;
        comments: { nodes: Written[] };
      }[]
    ).map<Thread>((thread) => ({
      path: thread.path,
      line: thread.line ?? thread.originalLine,
      resolved: thread.isResolved,
      outdated: thread.isOutdated,
      review: thread.comments.nodes[0]?.pullRequestReview?.id,
      comments: thread.comments.nodes.map(remark),
    })),
    comments: (node.comments.nodes as Written[]).map(remark),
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

async function amend(
  token: string,
  pull: { owner: string; repository: string; number: number },
  kind: "reviewer" | "label" | "assignee",
  value: string,
  on: boolean,
) {
  const base = `https://api.github.com/repos/${pull.owner}/${pull.repository}`;
  const [path, body] = {
    reviewer: [`/pulls/${pull.number}/requested_reviewers`, { reviewers: [value] }],
    assignee: [`/issues/${pull.number}/assignees`, { assignees: [value] }],
    label: on
      ? [`/issues/${pull.number}/labels`, { labels: [value] }]
      : [`/issues/${pull.number}/labels/${encodeURIComponent(value)}`, undefined],
  }[kind] as [string, object | undefined];
  const response = await fetch(base + path, {
    method: on ? "POST" : "DELETE",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    throw new Error(`GitHub: ${problem.message ?? response.statusText}`);
  }
}

// Your own open pull request: to draft, back to ready for review, or closed. Refuses one that is not yours.
async function setState(
  token: string,
  pull: { owner: string; repository: string; number: number },
  to: "draft" | "ready" | "closed",
) {
  const url = `https://api.github.com/repos/${pull.owner}/${pull.repository}/pulls/${pull.number}`;
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" };
  const said = async (response: Response) => {
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`GitHub: ${body.message ?? response.statusText}`);
    return body as { node_id: string; user: { login: string } };
  };
  const now = await said(await fetch(url, { headers, cache: "no-store" }));
  if (now.user.login !== (await viewer(token)).login) throw new Error("This pull request is not yours.");
  if (to === "closed")
    return void (await said(await fetch(url, { method: "PATCH", headers, body: '{"state":"closed"}' })));
  if (!/^[\w=-]+$/.test(now.node_id)) throw new Error("GitHub: unexpected id.");
  const change = to === "draft" ? "convertPullRequestToDraft" : "markPullRequestReadyForReview";
  await graphql(token, `mutation { ${change}(input: { pullRequestId: "${now.node_id}" }) { clientMutationId } }`);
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
  const response = await fetch(
    `https://api.github.com/repos/${pull.owner}/${pull.repository}/pulls/${pull.number}/reviews`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
      body: JSON.stringify({
        commit_id: review.commit,
        event: review.event,
        body: review.body,
        comments: review.comments,
      }),
    },
  );
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) {
    const details = (answer.errors ?? []).map((error: unknown) =>
      typeof error === "string" ? error : JSON.stringify(error),
    );
    throw new Error(`GitHub: ${[answer.message ?? response.statusText, ...details].join(" ")}`);
  }
  return answer.html_url as string;
}

// The title and verdict of each pull request, as "owner/repository#number", in one request.
async function headsRaw(token: string, pulls: string[]): Promise<Record<string, { title: string; verdict: Verdict }>> {
  if (!pulls.length) return {};
  const data = await graphql(
    token,
    `{ ${pulls
      .map((pull, index) => {
        const [, owner, name, number] = /^(.+)\/(.+)#(\d+)$/.exec(pull)!;
        return `p${index}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { pullRequest(number: ${number}) { title state isDraft reviewDecision } }`;
      })
      .join("\n")} }`,
  );
  return Object.fromEntries(
    pulls.flatMap((pull, index) => {
      const node = data[`p${index}`]?.pullRequest;
      return node ? [[pull, { title: node.title, verdict: verdictOf(node) }]] : [];
    }),
  );
}

async function numbersRaw(token: string, owners: string[], everywhere: boolean) {
  const scope = owners.map((owner) => `user:${owner}`).join(" ");
  const today = Date.now();
  const weeks = Array.from({ length: WEEKS }, (_, index) => {
    const end = today - (WEEKS - 1 - index) * 7 * DAY;
    return `${day(end - 6 * DAY)}..${day(end)}`;
  });
  const since = `created:>=${day(today - DAYS * DAY)}`;

  const filters = [
    ...weeks.map((week) => `created:${week}`),
    ...weeks.map((week) => `merged:${week}`),
    ...categories.map((category) => `${category.filter} ${since}`),
    "is:open review:required",
    "is:open review:changes_requested",
  ]
    .map((filter) => `${filter} ${scope}`)
    // Like the table's own views, yours also reach outside your organizations when none is picked.
    .concat(
      ["is:open review-requested:@me", "is:open author:@me"].map((filter) => `${filter} ${everywhere ? "" : scope}`),
    );
  // GitHub runs the searches in one request one after another, so they go out in parallel batches instead.
  const batches = Array.from({ length: Math.ceil(filters.length / BATCH) }, (_, index) =>
    filters.slice(index * BATCH, (index + 1) * BATCH),
  );

  const counted = await Promise.all([
    ...batches.map(async (batch) => {
      const result = await graphql(
        token,
        `{ ${batch.map((filter, index) => `c${index}: search(type: ISSUE, first: 1, query: "is:pr ${filter}") { issueCount }`).join("\n")} }`,
      );
      return batch.map((_, index) => result[`c${index}`].issueCount as number);
    }),
  ]);

  const counts = counted.flat();
  const opened = counts.slice(0, WEEKS);
  const merged = counts.slice(WEEKS, WEEKS * 2);
  const outcomes = counts.slice(WEEKS * 2, WEEKS * 2 + categories.length);
  const [awaiting, changes, review, mine] = counts.slice(-4);

  const stats: Stat[] = [
    { label: "Needs your review", value: count(review), note: `${count(mine)} of yours open` },
    {
      label: "Opened",
      value: count(sum(opened.slice(-4))),
      delta: change(opened),
      note: "pull requests, last 4 weeks",
      trend: opened,
    },
    {
      label: "Merged",
      value: count(sum(merged.slice(-4))),
      delta: change(merged),
      note: "pull requests, last 4 weeks",
      trend: merged,
    },
    {
      label: "Awaiting review",
      value: count(awaiting),
      note: `${count(changes)} with changes requested`,
    },
  ];

  return {
    stats,
    categories: categories.map<Category>((category, index) => ({
      label: category.label,
      swatch: category.swatch,
      count: outcomes[index],
    })),
  };
}

// Every read above comes in three: the fetch itself, a copy in Next's cache for an app that many people sign
// in to, and the one the pages call. For the app you run yourself that one keeps the answer in the
// database (lib/kept.ts), for `ttl` seconds as fresh.
function stored<A extends unknown[], T>(
  name: string,
  ttl: number | ((...args: A) => number),
  raw: (token: string, ...args: A) => Promise<T>,
  cached: (token: string, ...args: A) => Promise<T>,
  wait = false,
  newest?: (token: string, ...args: A) => Promise<string>,
  every?: number,
) {
  return (personal: string, ...args: A) =>
    process.env.AUTH_GITHUB_ID
      ? cached(personal, ...args)
      : kept(
          // Per account, told by its token: after `gh auth switch` the answers of the other one do not fit.
          `${name}:${createHash("sha256").update(personal).digest("hex").slice(0, 8)}:${JSON.stringify(args)}`,
          typeof ttl === "number" ? ttl : ttl(...args),
          () => raw(personal, ...args),
          wait,
          newest && (() => newest(personal, ...args)),
          every,
        );
}

async function viewerCached(token: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(TAG);
  return viewerRaw(token);
}
async function weekCached(token: string, scope: string, index: number, current: boolean) {
  "use cache";
  if (current) cacheLife("minutes");
  else cacheLife("hours");
  cacheTag(TAG);
  return weekRaw(token, scope, index);
}
async function calendarCached(token: string, owners: string[]) {
  "use cache";
  cacheLife("minutes");
  cacheTag(TAG);
  return calendarRaw(token, owners);
}
async function pullViewsCached(token: string, owners: string[], everywhere: boolean) {
  "use cache";
  cacheLife("minutes");
  cacheTag(TAG);
  return pullViewsRaw(token, owners, everywhere);
}
async function openedOnCached(token: string, owners: string[], date: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(TAG);
  return openedOnRaw(token, owners, date);
}
async function choicesCached(token: string) {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG);
  return choicesRaw(token);
}
async function feedCached(token: string, owners: string[], everywhere: boolean) {
  "use cache";
  cacheLife("minutes");
  cacheTag(TAG);
  return feedRaw(token, owners, everywhere);
}
async function numbersCached(token: string, owners: string[], everywhere: boolean) {
  "use cache";
  cacheLife("minutes");
  cacheTag(TAG);
  return numbersRaw(token, owners, everywhere);
}

const HOUR = 3600;
const viewer = stored("viewer", HOUR, viewerRaw, viewerCached);
// A week more than five weeks back hardly changes, and the year costs about 60 requests.
const week = stored(
  "week",
  (_scope, _index, current) => (current ? 300 : 7 * 24 * HOUR),
  (personal: string, scope: string, index: number, current: boolean) => (void current, weekRaw(personal, scope, index)),
  weekCached,
  // The calendar is built from the weeks, so an old week would make an old calendar that counts as new.
  true,
);
const calendar = stored("calendar", 300, calendarRaw, calendarCached);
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
const feedNewest = (token: string, owners: string[], everywhere: boolean) =>
  newest(token, [`involves:@me ${everywhere ? "" : owners.map((owner) => `user:${owner}`).join(" ")}`]);

// The lists and the feed ask every 15 and 30 seconds whether anything changed, and are fetched in full when
// something did, and anyway every one and three minutes: a finished check or a new conflict does not update
// a pull request. The counts, at some 30 searches, keep to every five minutes.
const pullViews = stored("views", 15, pullViewsRaw, pullViewsCached, false, viewsNewest, 60);
const openedOn = stored("opened", 120, openedOnRaw, openedOnCached);
const choices = stored("choices", HOUR, choicesRaw, choicesCached);
const feed = stored("feed", 30, feedRaw, feedCached, false, feedNewest, 180);
const numbers = stored("numbers", 300, numbersRaw, numbersCached);
// Only for the worktrees on this machine, so nothing is shared through Next's cache.
const heads = stored("heads", 120, headsRaw, headsRaw);

export {
  fileLines,
  TAG,
  amend,
  calendar,
  choices,
  explain,
  feed,
  freshPull,
  pull,
  pullTag,
  setState,
  submit,
  count,
  numbers,
  heads,
  openedOn,
  pullViews,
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
  Review,
  Reviewer,
  Remark,
  Thread,
};
