import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
process.env.CODEX_HOME = mkdtempSync(path.join(tmpdir(), "codex-"));
const { db } = await import("../lib/db.ts");
const { catalog } = await import("../lib/models.ts");
const { defaultModel, validChoice } = await import("../lib/agents.ts");

test("the pickers show the models each CLI offers now, and older saved names find the newest of their family", () => {
  assert.equal(defaultModel(catalog(), "Claude Code"), "Opus 5.5");
  assert.ok(Object.hasOwn(catalog().Codex, "GPT-6.3 Astra"), "without a cache the known Codex models stay");

  db()
    .prepare("INSERT INTO usage (session, model, pull, input, output, write5m, write1h, read, at) VALUES ('s', ?, 'a/b#1', 0, 0, 0, 0, 0, '')")
    .run("claude-opus-5-6");
  writeFileSync(
    path.join(process.env.CODEX_HOME!, "models_cache.json"),
    JSON.stringify({
      models: [
        { slug: "gpt-hidden", display_name: "Hidden", visibility: "hide", priority: 1, supported_reasoning_levels: [] },
        { slug: "gpt-7-luna", display_name: "GPT-7-Luna", visibility: "list", priority: 2, supported_reasoning_levels: [{ effort: "low" }, { effort: "xhigh" }] },
      ],
    }),
  );
  db()
    .prepare("INSERT INTO settings (key, value) VALUES ('agy-models', ?)")
    .run(JSON.stringify({ at: Date.now(), text: "Fetching available models...\ngemini-5-neon-xhigh\tGemini Neon (XHigh)\ngemini-5-neon-low\tGemini Neon (Low)\ngemini-pro-orchestrator-neon\tOrchestrator (Neon)\n" }));

  const now = catalog();
  assert.deepEqual(Object.keys(now["Claude Code"]), ["Fable 5.2", "Opus 5.6", "Sonnet 5.5", "Haiku 5.5"]);
  assert.deepEqual(now["Claude Code"]["Opus 5.6"].id, "opus");
  assert.deepEqual(now.Codex, { "GPT-7-Luna": { id: "gpt-7-luna", efforts: ["Low", "XHigh"] } });
  assert.deepEqual(now.Antigravity, { "Gemini Neon": { id: "gemini-5-neon", efforts: ["Low", "XHigh"] } });
  assert.ok(validChoice(now, "Claude Code", "Opus 5.5", "High"), "a rule saved as Opus 5.5 runs on Opus 5.6");
  assert.ok(validChoice(now, "Antigravity", "Gemini 4 Neon", "XHigh"));
  assert.ok(!validChoice(now, "Antigravity", "Gemini 4 Neon", "High"));
});
