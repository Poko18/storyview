import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { report, worthShowing } = await import("../lib/shipping.ts");

const sha = (letter: string) => letter.repeat(40);
const dockerfile = (pinned: string) => `RUN git clone https://github.com/acme/refine.git ./ && \\\n    git reset --hard ${pinned}\n`;
const pull = (number: number, title = `PR ${number}`) => ({
  number,
  url: `https://github.test/${number}`,
  title,
  branch: `b${number}`,
});

const pin = { id: 1, name: "Refine", source: "acme/refine", branch: "", deploy: "acme/docker", file: "x/Dockerfile", staging: 1, release: 2 };
const markers = [
  { id: 1, name: "Staging", repositories: [], match: "contains" as const, pattern: "do not merge", label: "staging", keepOut: true },
  { id: 2, name: "Release", repositories: [], match: "starts" as const, pattern: "release", label: "release", keepOut: false },
];

// A fake GitHub. Commits a..f on main; p is pinned at c, released at a; staging #9 pins f, a branch commit on top of d.
function reads(files: Record<string, string | undefined>) {
  const compares: Record<string, { sha: string; title: string }[]> = {
    [`${sha("c")}...main`]: [{ sha: sha("d"), title: "d" }, { sha: sha("e"), title: "e" }],
    [`${sha("a")}...${sha("c")}`]: [{ sha: sha("b"), title: "b" }, { sha: sha("c"), title: "c" }],
    [`main...${sha("f")}`]: [{ sha: sha("f"), title: "f" }],
    [`${sha("f")}...main`]: [{ sha: sha("e"), title: "e" }],
  };
  return {
    file: async (_repo: string, path: string, ref = "main") => files[`${path}@${ref}`],
    blame: async () => pull(5, "pin refine to c"),
    latestTag: async () => "v1.2.0",
    defaultBranch: async () => "main",
    compare: async (_repo: string, base: string, head: string) => compares[`${base}...${head}`] ?? [],
    pullsOf: async (_repo: string, shas: string[]) =>
      Object.fromEntries(shas.map((one) => [one, pull(one.charCodeAt(0), `PR of ${one[0]}`)])),
    openPulls: async (repo: string) =>
      repo === "acme/docker"
        ? [
            { ...pull(9, "test: staging image of the x branch (do not merge)"), sha: "head9" },
            { ...pull(10, "test: other image (do not merge)"), sha: "head10" },
            { ...pull(11, "chore(main): release 1.3.0"), sha: "head11" },
          ]
        : [{ ...pull(20, "fix(ACME-1): y"), sha: "head20" }],
    files: async (_repo: string, number: number) => (number === 9 ? ["x/Dockerfile"] : ["y/Dockerfile"]),
  };
}

const all = {
  "x/Dockerfile@main": dockerfile(sha("c")),
  "x/Dockerfile@v1.2.0": dockerfile(sha("a")),
  "x/Dockerfile@head9": dockerfile(sha("f")),
};

test("the report has the pin, the release, what merged since, what is not released, and the staging images", async () => {
  const done = await report(pin, reads(all), { markers, tested: (_repo, number) => number === "d".charCodeAt(0) });
  assert.deepEqual(done.problems, []);
  assert.deepEqual(done.pinned, { sha: sha("c"), pull: pull(5, "pin refine to c") });
  assert.deepEqual(done.released, { sha: sha("a"), tag: "v1.2.0" });
  assert.equal(done.releasePull?.number, 11);
  assert.deepEqual(
    done.merged.map((change) => [change.sha[0], change.pull?.number, change.tested]),
    [
      ["d", "d".charCodeAt(0), true],
      ["e", "e".charCodeAt(0), false],
    ],
  );
  assert.deepEqual(done.unreleased.map((change) => change.sha[0]), ["b", "c"]);
  assert.equal(done.staging.length, 1);
  const [image] = done.staging;
  assert.deepEqual([image.pull.number, image.sha, image.source?.number], [9, sha("f"), "f".charCodeAt(0)]);
  assert.deepEqual(image.adds.map((change) => change.sha[0]), ["f"]);
  assert.deepEqual(image.lacks, [sha("e")]);
  assert.deepEqual(done.sprint, []);
});

test("a file without the SHA gives a problem, and the staging images still show", async () => {
  const done = await report(pin, reads({ ...all, "x/Dockerfile@main": "FROM scratch\n" }), { markers });
  assert.equal(done.pinned, undefined);
  assert.match(done.problems.join(" "), /no SHA/i);
  assert.deepEqual([done.merged, done.unreleased], [[], []]);
  assert.equal(done.staging.length, 1);
});

test("with a tracker, changes get tickets and the sprint lists open pull requests in it", async () => {
  const ticket = (key: string, current: boolean) => ({ key, url: "", status: "In Progress", current, other: false });
  const done = await report(pin, reads(all), {
    markers,
    tickets: async (pulls) =>
      Object.fromEntries(pulls.map((one) => [one.number, ticket(`ACME-${one.number}`, one.number === 20)])),
  });
  assert.equal(done.merged[0].ticket?.key, `ACME-${"d".charCodeAt(0)}`);
  assert.deepEqual(done.sprint.map((one) => [one.number, one.ticket.key]), [[20, "ACME-20"]]);
});

test("a Jira that fails loses the tickets, not the commits", async () => {
  const done = await report(pin, reads(all), {
    markers,
    tickets: async () => Promise.reject(new Error("Jira answered 503")),
  });
  assert.equal(done.merged.length, 2);
  assert.equal(done.staging[0]?.adds.length, 1);
  assert.match(done.problems.join(" "), /Jira answered 503/);
});

test("a blame that fails keeps the pinned SHA", async () => {
  const failing = { ...reads(all), blame: async () => Promise.reject(new Error("GitHub: blame failed")) };
  const done = await report(pin, failing, { markers });
  assert.equal(done.pinned?.sha, sha("c"));
  assert.equal(done.merged.length, 2);
  assert.match(done.problems.join(" "), /blame failed/);
});

test("a read that fails is a problem, not an error", async () => {
  const failing = { ...reads(all), latestTag: async () => Promise.reject(new Error("GitHub: Bad credentials")) };
  const done = await report(pin, failing, { markers });
  assert.equal(done.released, undefined);
  assert.match(done.problems.join(" "), /Bad credentials/);
  assert.equal(done.merged.length, 2);
});

test("a pin is shown when something merged since it, something of the sprint waits, or a read failed", async () => {
  const ticket = (current: boolean) => ({ key: "ACME-1", url: "", status: "In Progress", current, other: false });
  const current = { markers, tickets: async (pulls: { number: number }[]) => Object.fromEntries(pulls.map((one) => [one.number, ticket(one.number === 20)])) };
  const idle = { ...reads(all), compare: async () => [], openPulls: async () => [] };
  assert.equal(worthShowing(await report(pin, reads(all), { markers })), true);
  assert.equal(worthShowing(await report(pin, idle, { markers })), false);
  assert.equal(worthShowing(await report(pin, { ...idle, openPulls: reads(all).openPulls }, { ...current })), true);
  assert.equal(worthShowing(await report(pin, reads({ ...all, "x/Dockerfile@main": "FROM scratch\n" }), { markers })), true);
});
