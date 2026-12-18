import assert from "node:assert/strict";
import { register } from "node:module";
import { test } from "node:test";

// lib/agent.ts is written for Next: its `@/` paths, `server-only` and extensionless `next/` imports are resolved here.
const root = new URL("../", import.meta.url).href;
register(
  "data:text/javascript," +
    encodeURIComponent(`
      import { existsSync } from "node:fs";
      export async function resolve(spec, context, next) {
        if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
        if (spec.startsWith("@/")) {
          const file = new URL(spec.slice(2) + ".ts", ${JSON.stringify(root)});
          if (existsSync(file)) return { url: file.href, shortCircuit: true };
        }
        if (spec.startsWith("next/") && !spec.endsWith(".js")) return next(spec + ".js", context);
        return next(spec, context);
      }`),
);
process.env.STORYVIEW_DB = ":memory:";
const sessions = new Map<
  string,
  { busy: boolean; ended?: boolean; asks?: boolean; prompting?: boolean; background?: Map<string, string> }
>();
(globalThis as { reviewSessions?: typeof sessions }).reviewSessions = sessions;
const {
  agentState,
  agyPromptWatcher,
  applyAgyRow,
  applyCodexRow,
  codexPromptWatcher,
  due,
  enqueue,
  launch,
  narrate,
  onFree,
  queued,
  requeue,
  reserve,
  wait,
} = await import("../lib/agent.ts");
const { reviewersOf } = await import("../lib/github.ts");

const pr = (number: number) => ({ owner: "o", repository: "r", number });
const choice = { agent: "Claude Code", model: "Opus 5.5", effort: "High" };
const handOut = (limit: number) => {
  const handed = due(limit);
  handed.forEach((entry) => entry.release());
  return handed;
};

test("a queued review waits, in its place and with its choice, while its own session is at work", () => {
  sessions.set("o/r#1", { busy: true });
  enqueue(pr(1), choice);
  enqueue(pr(2), choice);
  assert.deepEqual(handOut(3).map((entry) => entry.pull.number), [2]);
  assert.ok(queued(pr(1)));
  sessions.set("o/r#1", { busy: false });
  enqueue(pr(3), choice);
  const handed = handOut(3);
  assert.deepEqual(handed.map((entry) => entry.pull.number), [1, 3]);
  assert.deepEqual(handed[0].run, choice);
});

test("one handed out that could not start goes back first in line", () => {
  enqueue(pr(4), choice);
  enqueue(pr(5), choice);
  const [first] = handOut(1);
  requeue(first.pull, first.run);
  assert.deepEqual(handOut(5).map((entry) => entry.pull.number), [4, 5]);
});

test("new commits are queued only for a session that can take them", async () => {
  await assert.rejects(wait(pr(6), { from: "abcdef1" }), /session is gone/);
  assert.ok(!queued(pr(6)));
});

test("an agent at work takes a place, and a place given back is free again", () => {
  sessions.set("o/r#1", { busy: true });
  const place = reserve(2);
  assert.ok(place);
  assert.equal(reserve(2), undefined);
  place();
  const again = reserve(2);
  assert.ok(again);
  again();
});

test("a queued review is handed out as soon as an agent stops working, not at the next check", async () => {
  sessions.clear();
  const handed: number[] = [];
  onFree(() => handed.push(...handOut(1).map((entry) => entry.pull.number)));
  const told = narrate(pr(8));
  enqueue(pr(7), choice);
  assert.deepEqual(handOut(1), []);
  told.end();
  await new Promise((done) => setTimeout(done));
  assert.deepEqual(handed, [7]);
});

test("one held back from a drain keeps its place for a later one", () => {
  enqueue(pr(9), choice);
  enqueue(pr(10), choice);
  const handed = due(5, (pull) => pull.number !== 9);
  handed.forEach((entry) => entry.release());
  assert.deepEqual(handed.map((entry) => entry.pull.number), [10]);
  assert.deepEqual(handOut(5).map((entry) => entry.pull.number), [9]);
});

test("Antigravity launches with the effort encoded in the model slug and session settings", async () => {
  const launched = await launch("Gemini 4 Neon", "High", false, "Antigravity");
  assert.equal(launched.command, "agy");
  assert.ok(launched.flags.includes("--model"));
  assert.equal(launched.flags[launched.flags.indexOf("--model") + 1], "gemini-4-neon-high");
  assert.ok(launched.settingsFile);
  const { rm } = await import("node:fs/promises");
  if (launched.settingsFile) await rm(launched.settingsFile, { force: true });
  await assert.rejects(launch("Gemini 4 Neon", "Max", false, "Antigravity"), /Unknown agent, model or effort/);
});

test("agentState surfaces background runs and questions for live sessions on PR lists", () => {
  const done = new Map();
  sessions.set("o/r#20", { busy: false, background: new Map([["t1", "npm test"]]) });
  assert.equal(agentState(pr(20), done), "background");
  sessions.set("o/r#21", { busy: false, asks: true, background: new Map([["t1", "npm test"]]) });
  assert.equal(agentState(pr(21), done), "asking");
  sessions.set("o/r#23", { busy: true, prompting: true });
  assert.equal(agentState(pr(23), done), "asking");
  sessions.set("o/r#22", { busy: false, ended: true, prompting: true, background: new Map([["t1", "npm test"]]) });
  assert.equal(agentState(pr(22), done), undefined);
});

test("agyPromptWatcher detects Antigravity permission prompts across split PTY chunks and clears them", () => {
  const events: boolean[] = [];
  let state = false;
  const feed = agyPromptWatcher(
    (prompting) => {
      state = prompting;
      events.push(prompting);
    },
    () => state,
  );
  // Split OSC 2 sequence across two PTY chunks
  feed("noise\x1b]2;⚑ 1 needs ");
  feed("you · Antigravity CLI · Review PR\x07");
  // Duplicate prompt title does not refire
  feed("\x1b]2;⚑ 1 needs you · Antigravity CLI · Review PR\x07");
  // Unrelated window title is ignored
  feed("\x1b]2;pytest\x07");
  // Cleared Antigravity title ends prompting
  feed("\x1b]2;Antigravity CLI · Review PR\x07");
  // Open and close inside one chunk cancels out cleanly
  feed("\x1b]2;⚑ 1 needs you · Antigravity CLI\x07\x1b]2;Antigravity CLI\x07");
  // External reset (e.g. finishTurn) still lets a new prompt fire on the next turn
  feed("\x1b]2;⚑ 1 needs you · Antigravity CLI\x07");
  state = false;
  feed("\x1b]2;⚑ 1 needs you · Antigravity CLI\x07");
  assert.deepEqual(events, [true, false, true, true]);
});

test("Codex launches with model, reasoning effort, and read-only or auto sandbox flags", async () => {
  const ro = await launch("GPT-6.3 Astra", "XHigh", false, "Codex");
  assert.equal(ro.command, "codex");
  assert.equal(ro.flags[ro.flags.indexOf("-m") + 1], "gpt-6.3-astra");
  assert.ok(ro.flags.includes("model_reasoning_effort=xhigh"));
  assert.equal(ro.flags[ro.flags.indexOf("-s") + 1], "read-only");
  assert.ok(!ro.flags.includes("--approve-for-me"));
  assert.equal(ro.settingsFile, undefined);
  const edits = await launch("GPT-6 Luna", "High", true, "Codex");
  assert.ok(edits.flags.includes("--approve-for-me"));
  assert.ok(!edits.flags.includes("-s"));
  await assert.rejects(launch("GPT-6 Luna", "Ultra", false, "Codex"), /Unknown agent, model or effort/);
});

test("Codex rollout rows and OSC 7501 status track tool calls, turns, and permission prompts", () => {
  const session: { busy: boolean; asks?: boolean; prompting?: boolean; tools: number; last?: string } = {
    busy: false,
    tools: 0,
  };
  applyCodexRow({ type: "event_msg", payload: { type: "task_started" } }, session);
  assert.equal(session.busy, true);
  applyCodexRow(
    {
      type: "response_item",
      payload: { type: "function_call", name: "shell", arguments: '{"cmd":"git diff --stat"}' },
    },
    session,
  );
  assert.equal(session.tools, 1);
  assert.equal(session.last, "shell git diff --stat");
  assert.deepEqual(
    applyCodexRow({ type: "event_msg", payload: { type: "task_complete", last_agent_message: "All good." } }, session),
    { done: "All good." },
  );
  session.busy = true;
  session.prompting = true;
  assert.deepEqual(applyCodexRow({ type: "event_msg", payload: { type: "turn_aborted" } }, session), {
    aborted: true,
  });
  assert.equal(session.busy, false);
  assert.equal(session.prompting, false);

  const events: boolean[] = [];
  let state = false;
  const feed = codexPromptWatcher(
    (prompting) => {
      state = prompting;
      events.push(prompting);
    },
    () => state,
  );
  feed("\x1b]7501;state=working:app=codex\x1b\\");
  feed("chunk\x1b]7501;state=blocked:app=cod");
  feed("ex:kind=permission\x1b\\");
  feed("\x1b]7501;state=blocked:app=other\x1b\\");
  feed("\x1b]7501;state=clear\x1b\\");
  feed("\x1b]7501;state=blocked:app=codex:kind=permission\x1b\\");
  feed("\x1b]7501;state=working:app=codex\x1b\\");
  assert.deepEqual(events, [true, false, true, false]);
});

test("Antigravity background tasks track start, completion wakeup, and kill", () => {
  const session: { busy: boolean; asks?: boolean; tools: number; last?: string } = { busy: true, tools: 0 };
  const running = new Map<string, string>();
  applyAgyRow(
    {
      type: "GENERIC",
      status: "DONE",
      content: "Created At: 2026-12-18\nCompleted At: 2026-12-18\nTool is running as a background task with task id: fake/task-0",
    },
    session,
    running,
  );
  assert.equal(running.size, 0);
  applyAgyRow(
    {
      type: "GENERIC",
      status: "RUNNING",
      content:
        "Created At: 2026-12-18T11:00:00+01:00\nTool is running as a background task with task id: conv/task-7\nTask Description: npm test\nTask logs...",
    },
    session,
    running,
  );
  assert.deepEqual([...running], [["conv/task-7", "npm test"]]);
  assert.equal(applyAgyRow({ type: "PLANNER_RESPONSE", status: "DONE", content: "Waiting." }, session, running), "Waiting.");
  session.busy = false;
  // A still-running timeout wakeup keeps the task active.
  applyAgyRow(
    {
      type: "SYSTEM_MESSAGE",
      content: "[Message] timestamp=2026-12-18T11:05:00Z sender=conv/task-7 content=Background command is still running after 300s: npm test",
    },
    session,
    running,
  );
  assert.equal(running.size, 1);
  assert.equal(session.busy, true);
  // Batched completions clear every finished task, even if output mentions "still running".
  running.set("conv/task-9", "lint");
  applyAgyRow(
    {
      type: "SYSTEM_MESSAGE",
      content: [
        '[Message] sender=conv/task-7 content=Task id "conv/task-7" finished with result:\nserver still running',
        '[Message] sender=conv/task-9 content=Task id "conv/task-9" finished with result:',
      ].join("\n"),
    },
    session,
    running,
  );
  assert.equal(running.size, 0);
  // Explicit kill and system stop notice remove running tasks.
  running.set("conv/task-8", "watch");
  applyAgyRow(
    {
      type: "PLANNER_RESPONSE",
      status: "DONE",
      tool_calls: [{ name: "manage_task", args: { Action: '"kill"', TaskId: '"conv/task-8"' } }],
    },
    session,
    running,
  );
  assert.equal(running.size, 0);
  running.set("conv/task-10", "dev");
  applyAgyRow(
    { type: "SYSTEM_MESSAGE", content: "[Message] sender=system content=[Notice] All your subagents and background tasks have been stopped." },
    session,
    running,
  );
  assert.equal(running.size, 0);
});

test("reviewersOf keeps non-author COMMENTED reviewers behind pending and opinionated reviews", () => {
  const reviewers = reviewersOf({
    author: { login: "alice" },
    reviewRequests: { nodes: [{ requestedReviewer: { login: "bob", avatarUrl: "b.png" } }] },
    latestOpinionatedReviews: {
      nodes: [{ state: "APPROVED", author: { login: "carol", avatarUrl: "c.png" } }],
    },
    reviews: {
      nodes: [
        { state: "COMMENTED", author: { login: "alice", avatarUrl: "a.png" } },
        { state: "COMMENTED", author: { login: "carol", avatarUrl: "c.png" } },
        { state: "COMMENTED", author: { login: "dave", avatarUrl: "d.png" } },
      ],
    },
  });
  assert.deepEqual(reviewers, [
    { login: "bob", avatar: "b.png", state: "PENDING" },
    { login: "carol", avatar: "c.png", state: "APPROVED" },
    { login: "dave", avatar: "d.png", state: "COMMENTED" },
  ]);
});
