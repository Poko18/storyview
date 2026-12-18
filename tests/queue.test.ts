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
const sessions = new Map<string, { busy: boolean }>();
(globalThis as { reviewSessions?: typeof sessions }).reviewSessions = sessions;
const { due, enqueue, launch, narrate, onFree, queued, requeue, reserve, wait } = await import("../lib/agent.ts");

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
