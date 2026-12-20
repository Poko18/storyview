import type { Ticket } from "./jira.ts";
import type { Marker } from "./markers.ts";
import { covers, titleMatches } from "./match.ts";
import { pinnedSha, type Pin } from "./pins.ts";

type PullRef = { number: number; url: string; title: string; branch: string };
// A commit of the source, its pull request, that pull request's Jira ticket, and whether a Storyview review
// of it says how to test it.
type Change = { sha: string; title: string; pull?: PullRef; ticket?: Ticket; tested: boolean };
type Staging = { pull: PullRef; sha: string; source?: PullRef; adds: Change[]; lacks: string[] };
type Report = {
  pin: Pin;
  pinned?: { sha: string; pull?: PullRef };
  released?: { sha: string; tag: string };
  releasePull?: PullRef;
  merged: Change[];
  unreleased: Change[];
  staging: Staging[];
  sprint: (PullRef & { ticket: Ticket })[];
  problems: string[];
};
// What the report reads from GitHub. `ref` is the default branch when left out.
type Reads = {
  file(repo: string, path: string, ref?: string): Promise<string | undefined>;
  blame(repo: string, path: string, line: number): Promise<PullRef | undefined>;
  latestTag(repo: string): Promise<string | undefined>;
  defaultBranch(repo: string): Promise<string>;
  compare(repo: string, base: string, head: string): Promise<{ sha: string; title: string }[]>;
  pullsOf(repo: string, shas: string[]): Promise<Record<string, PullRef>>;
  openPulls(repo: string): Promise<(PullRef & { sha: string })[]>;
  files(repo: string, number: number): Promise<string[]>;
};
type Extras = {
  markers: Marker[];
  // The Jira tickets of pull requests of the source, by number. Left out without a tracker.
  tickets?: (pulls: PullRef[]) => Promise<Record<number, Ticket>>;
  tested?: (repo: string, number: number) => boolean;
};

// What a pinned image does not ship yet. Every part that fails becomes a problem to show, and the parts that
// do not need it go on.
async function report(pin: Pin, reads: Reads, extras: Extras): Promise<Report> {
  const problems: string[] = [];
  const step = async <T>(part: string, run: () => Promise<T>, fallback: T) => {
    try {
      return await run();
    } catch (error) {
      problems.push(`${part}: ${error instanceof Error ? error.message : "GitHub did not answer."}`);
      return fallback;
    }
  };
  const marked = (id: number | undefined, title: string) => {
    const marker = extras.markers.find((item) => item.id === id);
    return Boolean(marker && covers(marker.repositories, pin.deploy) && titleMatches(marker, title));
  };
  const changes = async (commits: { sha: string; title: string }[]): Promise<Change[]> => {
    const pulls = commits.length ? await reads.pullsOf(pin.source, commits.map((commit) => commit.sha)) : {};
    const unique = [...new Map(Object.values(pulls).map((pull) => [pull.number, pull])).values()];
    // Jira that fails loses the tickets only: the commits still show.
    const tickets =
      extras.tickets && unique.length
        ? await extras.tickets(unique).catch((error) => {
            const problem = `Tickets: ${error instanceof Error ? error.message : "Jira did not answer."}`;
            if (!problems.includes(problem)) problems.push(problem);
            return {} as Record<number, Ticket>;
          })
        : {};
    return commits.map(({ sha, title }) => {
      const pull = pulls[sha];
      return {
        sha,
        title,
        pull,
        ticket: pull && tickets[pull.number],
        tested: Boolean(pull && extras.tested?.(pin.source, pull.number)),
      };
    });
  };

  const branch = pin.branch || (await step("Source branch", () => reads.defaultBranch(pin.source), "main"));
  const pinned = await step(
    "Pinned",
    async () => {
      const text = await reads.file(pin.deploy, pin.file);
      if (text === undefined) throw new Error(`${pin.file} is not in ${pin.deploy}.`);
      const found = pinnedSha(text, pin);
      if (!found) throw new Error(`${pin.file} has no SHA of ${pin.source}.`);
      const pull = await step("Who pinned it", () => reads.blame(pin.deploy, pin.file, found.line), undefined);
      return { sha: found.sha, pull };
    },
    undefined,
  );
  const released = await step(
    "Released",
    async () => {
      const tag = await reads.latestTag(pin.deploy);
      const text = tag && (await reads.file(pin.deploy, pin.file, tag));
      const found = text ? pinnedSha(text, pin) : undefined;
      return tag && found ? { sha: found.sha, tag } : undefined;
    },
    undefined,
  );
  const open = await step("Open pull requests", () => reads.openPulls(pin.deploy), []);
  const releasePull = pin.release ? open.find((pull) => marked(pin.release, pull.title)) : undefined;
  const merged = pinned
    ? await step("Merged since the pin", async () => changes(await reads.compare(pin.source, pinned.sha, branch)), [])
    : [];
  const unreleased =
    pinned && released && released.sha !== pinned.sha
      ? await step(
          "Pinned, not released",
          async () => changes(await reads.compare(pin.source, released.sha, pinned.sha)),
          [],
        )
      : [];

  const staging: Staging[] = [];
  for (const pull of pin.staging ? open.filter((item) => marked(pin.staging, item.title)) : [])
    await step(
      `Staging #${pull.number}`,
      async () => {
        if (!(await reads.files(pin.deploy, pull.number)).includes(pin.file)) return;
        const text = await reads.file(pin.deploy, pin.file, pull.sha);
        const found = text ? pinnedSha(text, pin) : undefined;
        if (!found) throw new Error(`it changes ${pin.file} but has no SHA of ${pin.source}.`);
        const [sources, adds, behind] = await Promise.all([
          reads.pullsOf(pin.source, [found.sha]),
          reads.compare(pin.source, branch, found.sha).then(changes),
          reads.compare(pin.source, found.sha, branch),
        ]);
        const after = new Set(merged.map((change) => change.sha));
        staging.push({
          pull: { number: pull.number, url: pull.url, title: pull.title, branch: pull.branch },
          sha: found.sha,
          source: sources[found.sha],
          adds,
          lacks: behind.map((commit) => commit.sha).filter((sha) => after.has(sha)),
        });
      },
      undefined,
    );

  const sprint = extras.tickets
    ? await step(
        "In the sprint",
        async () => {
          const pulls = await reads.openPulls(pin.source);
          const tickets = pulls.length ? await extras.tickets!(pulls) : {};
          return pulls.flatMap(({ sha, ...pull }) =>
            (void sha, tickets[pull.number]?.current ? [{ ...pull, ticket: tickets[pull.number] }] : []),
          );
        },
        [],
      )
    : [];

  return { pin, pinned, released, releasePull, merged, unreleased, staging, sprint, problems };
}

// A pin with nothing merged since it and nothing of the sprint still open has nothing to show. One that has a
// problem stays: the problem is what it shows.
const worthShowing = (done: Report) => done.merged.length > 0 || done.sprint.length > 0 || done.problems.length > 0;

export { report, worthShowing };
export type { Change, PullRef, Reads, Report, Staging };
