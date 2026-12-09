import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { removeRule, rules, saveRule, standing, starter } = await import("../lib/rules.ts");

const base = { model: "Opus 5.5", effort: "High" };
const api = { owner: "Acme", repository: "api", number: 1 };
const web = { owner: "acme", repository: "web", number: 2 };
const other = { owner: "else", repository: "api", number: 3 };

test("a rule applies to its repository, its owner, or everything, and only while it is on", () => {
  saveRule({ ...base, name: "All", instructions: "Be brief." });
  saveRule({ ...base, name: "Acme", repository: "acme/*", instructions: "Check migrations." });
  saveRule({ ...base, name: "Api", repository: "acme/api", start: true, auto: true });
  saveRule({ ...base, name: "Off", repository: "acme/web", start: true, on: false });

  assert.equal(standing(api), "All:\nBe brief.\n\nAcme:\nCheck migrations.");
  assert.equal(standing(other), "All:\nBe brief.");
  assert.deepEqual(starter(api), { agent: "Claude Code", model: "Opus 5.5", effort: "High", auto: true });
  assert.equal(starter(web), undefined);

  const off = rules().find((rule) => rule.name === "Off")!;
  saveRule({ ...off, on: true });
  assert.equal(starter(web)?.model, "Opus 5.5");
  removeRule(off.id);
  assert.equal(starter(web), undefined);
});

test("a rule that would do nothing, or names no real repository or model, is refused", () => {
  assert.throws(() => saveRule({ ...base, name: "Empty" }), /Add instructions/);
  assert.throws(() => saveRule({ ...base, name: "Path", repository: "acme", instructions: "x" }), /owner\/name/);
  assert.throws(() => saveRule({ name: "Model", model: "Nope", effort: "High", instructions: "x" }), /Unknown/);
});
