import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
process.env.CODEX_HOME = mkdtempSync(path.join(tmpdir(), "codex-"));
process.env.CLAUDE_CONFIG_DIR = mkdtempSync(path.join(tmpdir(), "claude-"));
const { db } = await import("../lib/db.ts");
const { catalog } = await import("../lib/models.ts");
const { defaultModel, modelOf, validChoice } = await import("../lib/agents.ts");

test("the pickers show the models each CLI offers now, and older saved names find the newest of their family", () => {
  assert.equal(defaultModel(catalog(), "Claude Code"), "Opus 5.5");
  assert.ok(Object.hasOwn(catalog().Codex, "GPT-6.3 Astra"), "without a cache the known Codex models stay");

  const claude = (id: string, name: string, family: string, section = "main") => ({ id, name, section, runtime: { family, effort_levels: ["low", "max"] } });
  mkdirSync(path.join(process.env.CLAUDE_CONFIG_DIR!, "cache", "model-catalog"), { recursive: true });
  writeFileSync(
    path.join(process.env.CLAUDE_CONFIG_DIR!, "cache", "model-catalog", "org-cc.json"),
    JSON.stringify({
      fetchedAt: 1,
      catalog: {
        config: {
          models: [
            claude("claude-opus-5-6", "Opus 5.6", "opus"),
            claude("claude-opus-5-5", "Opus 5.5", "opus"),
            claude("claude-sonnet-5-6", "Sonnet 5.6", "sonnet"),
            claude("claude-opus-4-8", "Opus 4.8", "opus", "overflow"),
            claude("claude-haiku-4-5", "Haiku 4.5", "haiku", "overflow"),
          ],
        },
      },
    }),
  );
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
  assert.deepEqual(now["Claude Code"], {
    "Opus 5.6": { id: "claude-opus-5-6", efforts: ["Low", "Max"] },
    "Sonnet 5.6": { id: "claude-sonnet-5-6", efforts: ["Low", "Max"] },
  });
  assert.deepEqual(now.Codex, { "GPT-7-Luna": { id: "gpt-7-luna", efforts: ["Low", "XHigh"] } });
  assert.deepEqual(now.Antigravity, { "Gemini Neon": { id: "gemini-5-neon", efforts: ["Low", "XHigh"] } });
  assert.ok(validChoice(now, "Claude Code", "Opus 5.5", "Max"), "a rule saved as Opus 5.5 runs on Opus 5.6");
  assert.ok(validChoice(now, "Antigravity", "Gemini 4 Neon", "XHigh"));
  assert.ok(!validChoice(now, "Antigravity", "Gemini 4 Neon", "High"));
});

test("a model saved with other spaces and dashes is the same model, not a newer one of its family", () => {
  const model = (id: string) => ({ id, efforts: [] });
  const listed = { Codex: { "GPT-6-Luna": model("gpt-6-luna"), "GPT-5.6-Luna": model("gpt-5.6-luna") } };
  assert.equal(modelOf(listed, "Codex", "GPT-5.6 Luna")?.[1].id, "gpt-5.6-luna");
  assert.equal(modelOf(listed, "Codex", "GPT-5.5 Luna")?.[1].id, "gpt-6-luna");
});
