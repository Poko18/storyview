import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
// Not the Codex models this machine has.
process.env.CODEX_HOME = "/nonexistent";
process.env.CLAUDE_CONFIG_DIR = "/nonexistent";
const { notifying, notifyingMine, removeRule, rules, saveRule, standing, starter } = await import("../lib/rules.ts");

const base = { model: "Opus 5.5", effort: "High" };
const api = { owner: "Acme", repository: "api", number: 1 };
const web = { owner: "acme", repository: "web", number: 2 };
const other = { owner: "else", repository: "api", number: 3 };

test("a new install has a rule for the usual news about your own pull requests", () => {
  assert.deepEqual(notifyingMine(api, "approved"), ["app", "mac"]);
  assert.deepEqual(notifyingMine(api, "failing"), []);
  for (const rule of rules()) removeRule(rule.id);
});

test("a rule applies to its repository, its owner, or everything, and only while it is on", () => {
  saveRule({ ...base, name: "All", instructions: "Be brief." });
  saveRule({ ...base, name: "Acme", repositories: ["acme/*"], instructions: "Check migrations." });
  saveRule({ ...base, name: "Api", repositories: ["acme/api", "else/x"], authors: ["Ana"], start: true, auto: true });
  saveRule({ ...base, name: "Off", repositories: ["acme/web"], start: true, on: false });

  saveRule({ ...base, name: "Asked", requested: true, instructions: "Be strict." });

  assert.equal(standing(api, "ana", false), "All:\nBe brief.\n\nAcme:\nCheck migrations.");
  assert.equal(standing(other, "ana", false), "All:\nBe brief.");
  assert.equal(standing(other, "ana", true), "All:\nBe brief.\n\nAsked:\nBe strict.");
  assert.deepEqual(starter(api, "ana"), { agent: "Claude Code", model: "Opus 5.5", effort: "High", auto: true });
  assert.equal(starter(api, "bo"), undefined);
  assert.equal(starter(web, "ana"), undefined);

  const off = rules().find((rule) => rule.name === "Off")!;
  saveRule({ ...off, on: true });
  assert.equal(starter(web, "ana")?.model, "Opus 5.5");
  removeRule(off.id);
  assert.equal(starter(web, "ana"), undefined);
});

test("a rule that would do nothing, or names no real repository or model, is refused", () => {
  assert.throws(() => saveRule({ ...base, name: "Empty", notify: ["email"] as never }), /Add instructions/);
  assert.throws(() => saveRule({ ...base, name: "Path", repositories: ["acme"], instructions: "x" }), /owner\/name/);
  assert.throws(() => saveRule({ name: "Model", model: "Nope", effort: "High", instructions: "x" }), /Unknown/);
});

test("a rule that only notifies tells you where its matching rules say", () => {
  assert.deepEqual(notifying({ owner: "acme", repository: "web", number: 1 }, "bob"), ["app", "mac"]);
  saveRule({ ...base, name: "Web, in the app", repositories: ["acme/web"], notify: ["app"] });
  saveRule({ ...base, name: "Ana, on the Mac", authors: ["ana"], notify: ["mac", "app"] });
  const web = { owner: "acme", repository: "web", number: 1 };
  assert.deepEqual(notifying(web, "bob"), ["app"]);
  assert.deepEqual(notifying(web, "ana").toSorted(), ["app", "mac"]);
  assert.deepEqual(notifying({ ...web, repository: "api" }, "bob"), []);
  for (const rule of rules()) removeRule(rule.id);
});

test("a rule can pick Antigravity with Neon in High or XHigh effort and refuses unsupported combinations", () => {
  saveRule({
    name: "Neon High",
    repositories: ["acme/api"],
    start: true,
    agent: "Antigravity",
    model: "Gemini 4 Neon",
    effort: "High",
    auto: true,
  });
  assert.deepEqual(starter(api, "ana"), {
    agent: "Antigravity",
    model: "Gemini Neon",
    effort: "High",
    auto: true,
  });
  assert.throws(
    () =>
      saveRule({
        name: "Bad Carbon effort",
        agent: "Antigravity",
        model: "Gemini 4 Carbon",
        effort: "XHigh",
        instructions: "x",
      }),
    /Unknown/,
  );
  assert.throws(
    () =>
      saveRule({
        name: "Mismatched model",
        agent: "Antigravity",
        model: "Opus 5.5",
        effort: "High",
        instructions: "x",
      }),
    /Unknown/,
  );
  for (const rule of rules()) removeRule(rule.id);
  saveRule({
    name: "Codex Astra",
    repositories: ["acme/api"],
    start: true,
    agent: "Codex",
    model: "GPT-6.3 Astra",
    effort: "XHigh",
    auto: false,
  });
  assert.deepEqual(starter(api, "ana"), {
    agent: "Codex",
    model: "GPT-6.3 Astra",
    effort: "XHigh",
    auto: false,
  });
  for (const rule of rules()) removeRule(rule.id);
});

test("your own pull requests are told as their rules say", () => {
  for (const rule of rules()) removeRule(rule.id);
  assert.deepEqual(notifyingMine(api, "approved"), []);
  saveRule({ ...base, kind: "mine", name: "Mine", repositories: ["acme/web"], events: ["failing"], notify: ["mac"] });
  assert.deepEqual(notifyingMine(api, "approved"), []);
  assert.deepEqual(notifyingMine(web, "failing"), ["mac"]);
  // It does not count as a rule about review requests.
  assert.deepEqual(notifying(api, "ana"), ["app", "mac"]);
  saveRule({ ...rules()[0], on: false });
  assert.deepEqual(notifyingMine(web, "failing"), []);
  // One with nothing ticked keeps quiet.
  saveRule({ ...base, kind: "mine", name: "Quiet", events: [], notify: [] });
  assert.deepEqual(notifyingMine(api, "approved"), []);
});
