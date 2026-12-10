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
  assert.throws(() => saveRule({ ...base, name: "Empty" }), /Add instructions/);
  assert.throws(() => saveRule({ ...base, name: "Path", repositories: ["acme"], instructions: "x" }), /owner\/name/);
  assert.throws(() => saveRule({ name: "Model", model: "Nope", effort: "High", instructions: "x" }), /Unknown/);
});

test("every ready-made rule can be stored as it is", async () => {
  const { presets } = await import("../lib/presets.ts");
  for (const preset of presets) saveRule({ ...base, ...preset.rule, name: preset.name, preset: preset.id });
  assert.deepEqual(
    rules()
      .filter((rule) => rule.preset)
      .map((rule) => rule.preset),
    presets.map((preset) => preset.id),
  );
});
