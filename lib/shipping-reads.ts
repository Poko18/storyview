import "server-only";
import { graphql, rest, stored } from "./github.ts";
import type { PullRef, Reads } from "./shipping.ts";

const MINUTES = 300;
const pullRef = (node: { number: number; url: string; title: string; headRefName: string }): PullRef => ({
  number: node.number,
  url: node.url,
  title: node.title,
  branch: node.headRefName,
});
const nameOf = (repo: string) => {
  const [owner, name] = repo.split("/");
  return `owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}`;
};

// A file's text at a ref, or nothing when the file is not there.
async function fileRaw(token: string, repo: string, path: string, ref?: string) {
  const response = await fetch(
    `https://api.github.com/repos/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`,
    { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github.raw+json" }, cache: "no-store" },
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}.`);
  return response.text();
}

// The pull request that last changed a line of a file on the default branch.
async function blameRaw(token: string, repo: string, path: string, line: number) {
  const data = await graphql(
    token,
    `{ repository(${nameOf(repo)}) { defaultBranchRef { target { ... on Commit { blame(path: ${JSON.stringify(path)}) {
      ranges { startingLine endingLine commit { associatedPullRequests(first: 1) { nodes { number url title headRefName } } } }
    } } } } } }`,
  );
  const ranges = data.repository.defaultBranchRef.target.blame.ranges as {
    startingLine: number;
    endingLine: number;
    commit: { associatedPullRequests: { nodes: { number: number; url: string; title: string; headRefName: string }[] } };
  }[];
  const node = ranges.find((range) => range.startingLine <= line && line <= range.endingLine)?.commit
    .associatedPullRequests.nodes[0];
  return node ? pullRef(node) : null;
}

async function latestTagRaw(token: string, repo: string) {
  return (await rest(token, `${repo}/releases/latest`).catch(() => null))?.tag_name ?? null;
}

async function defaultBranchRaw(token: string, repo: string) {
  return (await rest(token, repo)).default_branch as string;
}

// ponytail: GitHub lists at most 250 commits in a comparison. Page through it if a pin falls that far behind.
async function compareRaw(token: string, repo: string, base: string, head: string) {
  const body = await rest(token, `${repo}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`);
  return (body.commits as { sha: string; commit: { message: string } }[]).map((commit) => ({
    sha: commit.sha,
    title: commit.commit.message.split("\n")[0],
  }));
}

// The pull request of each commit, 50 commits to a query.
async function pullsOfRaw(token: string, repo: string, shas: string[]) {
  const found: Record<string, PullRef> = {};
  for (let start = 0; start < shas.length; start += 50) {
    const part = shas.slice(start, start + 50);
    const data = await graphql(
      token,
      `{ repository(${nameOf(repo)}) { ${part
        .map(
          (sha, index) =>
            `c${index}: object(oid: ${JSON.stringify(sha)}) { ... on Commit { associatedPullRequests(first: 1) { nodes { number url title headRefName } } } }`,
        )
        .join("\n")} } }`,
    );
    part.forEach((sha, index) => {
      const node = data.repository[`c${index}`]?.associatedPullRequests.nodes[0];
      if (node) found[sha] = pullRef(node);
    });
  }
  return found;
}

// ponytail: the first 100 open pull requests.
async function openPullsRaw(token: string, repo: string) {
  const pulls = (await rest(token, `${repo}/pulls?state=open&per_page=100`)) as {
    number: number;
    html_url: string;
    title: string;
    head: { ref: string; sha: string };
  }[];
  return pulls.map((pull) => ({
    number: pull.number,
    url: pull.html_url,
    title: pull.title,
    branch: pull.head.ref,
    sha: pull.head.sha,
  }));
}

// ponytail: the first 100 files of a pull request.
async function filesRaw(token: string, repo: string, number: number) {
  return ((await rest(token, `${repo}/pulls/${number}/files?per_page=100`)) as { filename: string }[]).map(
    (file) => file.filename,
  );
}

// Kept five minutes, like the other GitHub answers, so a reload asks GitHub nothing.
const file = stored("ship-file", MINUTES, fileRaw);
const blame = stored("ship-blame", MINUTES, blameRaw);
const latestTag = stored("ship-tag", MINUTES, latestTagRaw);
const defaultBranch = stored("ship-branch", MINUTES, defaultBranchRaw);
const compare = stored("ship-compare", MINUTES, compareRaw);
const pullsOf = stored("ship-pulls", MINUTES, pullsOfRaw);
const openPulls = stored("ship-open", MINUTES, openPullsRaw);
const files = stored("ship-files", MINUTES, filesRaw);

const githubReads = (token: string): Reads => ({
  file: async (repo, path, ref) => (await file(token, repo, path, ref)) ?? undefined,
  blame: async (repo, path, line) => (await blame(token, repo, path, line)) ?? undefined,
  latestTag: async (repo) => (await latestTag(token, repo)) ?? undefined,
  defaultBranch: (repo) => defaultBranch(token, repo),
  compare: (repo, base, head) => compare(token, repo, base, head),
  pullsOf: (repo, shas) => pullsOf(token, repo, shas),
  openPulls: (repo) => openPulls(token, repo),
  files: (repo, number) => files(token, repo, number),
});

export { githubReads };
