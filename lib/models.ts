import { execFile } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { agents, efforts, type Catalog, type Model } from "./agents.ts";
import { db } from "./db.ts";

const effortName = (level: string) => (level === "xhigh" ? "XHigh" : level[0].toUpperCase() + level.slice(1));
const byEffort = (a: string, b: string) => (efforts.indexOf(a) >>> 0) - (efforts.indexOf(b) >>> 0);

// Claude Code keeps the models of the signed-in account in a cache it refreshes itself, newest first.
// The picker shows the newest of each family from its main list.
function claude(): Record<string, Model> | undefined {
  type Cached = { id: string; name: string; section: string; runtime?: { family: string; effort_levels?: string[] } };
  try {
    const folder = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(homedir(), ".claude"), "cache", "model-catalog");
    const newest = readdirSync(folder)
      .filter((file) => file.endsWith("-cc.json"))
      .map((file) => JSON.parse(readFileSync(path.join(folder, file), "utf8")) as { fetchedAt: number; catalog: { config: { models: Cached[] } } })
      .sort((a, b) => b.fetchedAt - a.fetchedAt)[0];
    const models: Record<string, Model> = {};
    const families = new Set<string>();
    for (const model of newest?.catalog.config.models ?? []) {
      const family = model.runtime?.family;
      if (model.section !== "main" || !family || families.has(family)) continue;
      families.add(family);
      models[model.name] = { id: model.id, efforts: model.runtime?.effort_levels?.map(effortName) ?? efforts };
    }
    return Object.keys(models).length ? models : undefined;
  } catch {
    return undefined;
  }
}

// Codex keeps the models the account can pick in a cache it refreshes itself.
function codex(): Record<string, Model> | undefined {
  type Cached = { slug: string; display_name: string; visibility: string; priority: number; supported_reasoning_levels: { effort: string }[] };
  try {
    const file = path.join(process.env.CODEX_HOME || path.join(homedir(), ".codex"), "models_cache.json");
    const listed = (JSON.parse(readFileSync(file, "utf8")) as { models: Cached[] }).models
      .filter((model) => model.visibility === "list")
      .sort((a, b) => a.priority - b.priority);
    if (!listed.length) return undefined;
    return Object.fromEntries(
      listed.map((model) => [
        model.display_name,
        { id: model.slug, efforts: model.supported_reasoning_levels.map((level) => effortName(level.effort)) },
      ]),
    );
  } catch {
    return undefined;
  }
}

// `agy models` prints one line per model and effort, such as "gemini-4-neon-high<tab>Gemini Neon (High)".
function antigravity(): Record<string, Model> | undefined {
  const kept = db().prepare("SELECT value FROM settings WHERE key = 'agy-models'").get() as { value: string } | undefined;
  const models: Record<string, { id: string; efforts: string[] }> = {};
  for (const [, id, level, name, effort] of (kept ? (JSON.parse(kept.value) as { text: string }).text : "").matchAll(
    /^(\S+)-([a-z]+)\t(.+) \((\w+)\)$/gm,
  )) {
    if (level !== effort.toLowerCase() || !efforts.includes(effort)) continue;
    (models[name] ??= { id, efforts: [] }).efforts.push(effort);
  }
  for (const model of Object.values(models)) model.efforts.sort(byEffort);
  return Object.keys(models).length ? models : undefined;
}

// It asks Google, so the answer is kept, and asked for again at most once an hour.
const HOUR = 60 * 60_000;
let asked = 0;
function askAntigravity() {
  const kept = db().prepare("SELECT value FROM settings WHERE key = 'agy-models'").get() as { value: string } | undefined;
  if (Date.now() - Math.max(asked, kept ? (JSON.parse(kept.value) as { at: number }).at : 0) < HOUR) return;
  asked = Date.now();
  execFile("agy", ["models"], { timeout: 60_000 }, (error, text) => {
    if (error) return;
    db()
      .prepare("INSERT INTO settings (key, value) VALUES ('agy-models', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(JSON.stringify({ at: Date.now(), text }));
  });
}

// The models each CLI offers now, falling back to the ones known without asking.
const catalog = (): Catalog => ({
  "Claude Code": claude() ?? agents["Claude Code"],
  Antigravity: antigravity() ?? agents.Antigravity,
  Codex: codex() ?? agents.Codex,
});

export { askAntigravity, catalog };
