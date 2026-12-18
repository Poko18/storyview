import "server-only";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { promisify } from "node:util";
import { clone, narrate, reopen, sessionState } from "@/lib/agent";
import { defaultAgent, type Target } from "@/lib/agents";

// What a scan and a repair share: a worktree of your local clone at the newest commit of a branch, and an
// agent that works in the background, beyond the request that started it.

const exec = promisify(execFile);

type Running = Map<number, AbortController>;
type Told = ReturnType<typeof narrate>;

// The local clone of "owner/name".
async function localClone(repository: string) {
  const [owner, name] = repository.split("/");
  const found = await clone({ owner, repository: name, number: 0 });
  if (!found)
    throw new Error(`No local clone of ${repository} found. Set REVIEW_REPOS to the folder that holds your clones.`);
  return found;
}

// `branch` of the clone (the default one when empty) fetched into `ref`, a ref of its own since FETCH_HEAD
// belongs to whichever fetch came last, and checked out at `place` with `add`, the rest of `git worktree add`.
async function worktreeAt(
  found: { repository: string; remote: string },
  branch: string,
  ref: string,
  place: string,
  add: string[],
  signal: AbortSignal,
) {
  const git = (...args: string[]) =>
    exec("git", ["-c", "core.hooksPath=/dev/null", "-C", found.repository, ...args], {
      timeout: 300_000,
      signal,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    });
  await git("fetch", found.remote, `+${branch || "HEAD"}:${ref}`);
  const sha = (await git("rev-parse", ref)).stdout.trim();
  // A run cut off earlier may have left the folder, and SQLite hands out the number of a removed one again.
  await rm(place, { recursive: true, force: true });
  await git("worktree", "prune");
  await git("worktree", "add", "--force", ...add, place, sha);
  return sha;
}

// Runs `work` and returns at once. While it runs, `running` holds the switch that stops it.
function inBackground(
  running: Running,
  id: number,
  told: Told,
  work: (signal: AbortSignal) => Promise<void>,
  done: string,
  failed: (note: string) => void,
  after?: () => void,
) {
  const stopped = new AbortController();
  running.set(id, stopped);
  void work(stopped.signal)
    .then(() => told.say(`# ${done}`, true))
    .catch((error) => {
      const note = stopped.signal.aborted
        ? "Stopped."
        : error instanceof Error
          ? error.message.split("\n")[0]
          : String(error);
      failed(note);
      told.say(`# ${note}`, true);
    })
    .finally(() => {
      told.end();
      running.delete(id);
      after?.();
    });
}

// Rows still marked running that this server does not run were cut off by a restart.
function cutOff(running: Running, rows: { id: number; state: string }[], failed: (id: number) => void) {
  for (const row of rows) if (row.state === "running" && !running.has(row.id)) failed(row.id);
}

// Whether the agent works, its session is open in a terminal, or the session can be opened again.
function jobSession(running: Running, id: number, target: Target, session: string | undefined, place: string) {
  const state = sessionState(target);
  const working = running.has(id);
  return {
    working,
    live: state.live && !working,
    resumable: Boolean(session) && !working && !state.live && existsSync(place),
  };
}

// Opens the agent's session of a finished run in a terminal, in its worktree, to ask it more.
async function continueJob(
  running: Running,
  kind: string,
  job: { id: number; session: string; agent?: string; model: string; effort: string } | undefined,
  target: Target,
  place: string,
  label: string,
  edits = false,
) {
  if (!job?.session) throw new Error(`This ${kind} has no session to go on with.`);
  if (running.has(job.id)) throw new Error(`The ${kind} is still running.`);
  if (!existsSync(place)) throw new Error(`The worktree of this ${kind} is gone.`);
  await reopen(
    target,
    place,
    job.session,
    job.model || "Sonnet 5.5",
    job.effort || "Medium",
    label,
    edits,
    job.agent || defaultAgent,
  );
}

export { continueJob, cutOff, inBackground, jobSession, localClone, worktreeAt };
