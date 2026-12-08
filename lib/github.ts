import "server-only";
import { cacheLife } from "next/cache";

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
  verdict: Verdict;
  checks: Checks;
  threads: number;
  unresolved: number;
  updated: string;
};

type Stat = { label: string; value: string; delta?: string; note: string; trend?: number[] };
type Category = { label: string; count: number; swatch: string };

type PullNode = {
  id: string;
  number: number;
  title: string;
  url: string;
  state: string;
  isDraft: boolean;
  updatedAt: string;
  reviewDecision: string | null;
  repository: { nameWithOwner: string };
  author: { login: string; avatarUrl: string } | null;
  reviewThreads: { totalCount: number; nodes: { isResolved: boolean }[] };
  commits: { nodes: { commit: { statusCheckRollup: { state: string } | null } }[] };
};

const WEEKS = 12;
const BATCH = 5;
const DAY = 86_400_000;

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
  { label: "Closed", filter: "is:closed is:unmerged", swatch: "bg-ink-600" },
];

function token() {
  return process.env.GITHUB_TOKEN?.trim() || undefined;
}

async function graphql(token: string, query: string) {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query }),
  });
  const body = await response.json().catch(() => ({}));
  // GitHub answers with partial data plus errors when one organization blocks the token. The rest is still usable.
  if (!body.data) throw new Error(`GitHub: ${body.errors?.[0]?.message ?? body.message ?? response.statusText}`);
  return body.data;
}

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

async function viewer(token: string) {
  "use cache";
  cacheLife("minutes");

  const data = await graphql(
    token,
    `
      {
        rateLimit {
          limit
          remaining
        }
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
    budget: data.rateLimit as { limit: number; remaining: number },
  };
}

// ponytail: every number is a live search count, nothing is stored. Move to a synced database when history
// beyond 12 weeks, or more owners than fit in GitHub's 256-character search query, is needed.
async function dashboard(token: string, owners: string[], months: number) {
  "use cache";
  cacheLife("minutes");

  const scope = owners.map((owner) => `user:${owner}`).join(" ");
  const today = Date.now();
  const weeks = Array.from({ length: WEEKS }, (_, index) => {
    const end = today - (WEEKS - 1 - index) * 7 * DAY;
    return `${day(end - 6 * DAY)}..${day(end)}`;
  });
  const since = `created:>=${day(today - months * 30 * DAY)}`;

  const filters = [
    ...weeks.map((week) => `created:${week}`),
    ...weeks.map((week) => `merged:${week}`),
    ...categories.map((category) => `${category.filter} ${since}`),
    "is:open review:required",
    "is:open review:changes_requested",
  ];
  // GitHub runs the searches in one request one after another, so they go out in parallel batches instead.
  const batches = Array.from({ length: Math.ceil(filters.length / BATCH) }, (_, index) =>
    filters.slice(index * BATCH, (index + 1) * BATCH),
  );

  const [data, ...counted] = await Promise.all([
    graphql(
      token,
      `{
        pulls: search(type: ISSUE, first: 30, query: "is:pr sort:updated-desc ${scope}") {
          nodes {
            ... on PullRequest {
              id number title url state isDraft updatedAt reviewDecision
              repository { nameWithOwner }
              author { login avatarUrl }
              reviewThreads(first: 50) { totalCount nodes { isResolved } }
              commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
            }
          }
        }
      }`,
    ),
    ...batches.map(async (batch) => {
      const result = await graphql(
        token,
        `{ ${batch.map((filter, index) => `c${index}: search(type: ISSUE, first: 1, query: "is:pr ${filter} ${scope}") { issueCount }`).join("\n")} }`,
      );
      return batch.map((_, index) => result[`c${index}`].issueCount as number);
    }),
  ]);

  const counts = counted.flat();
  const opened = counts.slice(0, WEEKS);
  const merged = counts.slice(WEEKS, WEEKS * 2);
  const outcomes = counts.slice(WEEKS * 2, WEEKS * 2 + categories.length);
  const [awaiting, changes] = counts.slice(-2);

  const stats: Stat[] = [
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

  const pulls = (data.pulls.nodes as (PullNode | null)[])
    .filter((node): node is PullNode => Boolean(node?.id))
    .map<PullRequest>((node) => ({
      id: node.id,
      number: node.number,
      title: node.title,
      url: node.url,
      repository: node.repository.nameWithOwner,
      author: { login: node.author?.login ?? "ghost", avatar: node.author?.avatarUrl ?? "" },
      verdict:
        node.state === "MERGED"
          ? "merged"
          : node.state === "CLOSED"
            ? "closed"
            : node.isDraft
              ? "draft"
              : (reviewStates[node.reviewDecision ?? ""] ?? "none"),
      checks: checkStates[node.commits.nodes[0]?.commit.statusCheckRollup?.state ?? ""] ?? "none",
      threads: node.reviewThreads.totalCount,
      unresolved: node.reviewThreads.nodes.filter((thread) => !thread.isResolved).length,
      updated: ago(node.updatedAt),
    }));

  return {
    stats,
    pulls,
    categories: categories.map<Category>((category, index) => ({
      label: category.label,
      swatch: category.swatch,
      count: outcomes[index],
    })),
  };
}

export { count, dashboard, token, viewer };
export type { Category, Checks, Owner, PullRequest, Stat, Verdict };
