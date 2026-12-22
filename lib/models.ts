import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { agents, efforts, type Catalog, type Model } from "./agents.ts";
import { db } from "./db.ts";

const effortName = (level: string) => (level === "xhigh" ? "XHigh" : level[0].toUpperCase() + level.slice(1));
const byEffort = (a: string, b: string) => (efforts.indexOf(a) >>> 0) - (efforts.indexOf(b) >>> 0);

// Claude Code runs each family by its alias, which is always the newest model. The name shows the
// newest version a session has answered with.
function claude(): Record<string, Model> {
  const seen = (db().prepare("SELECT DISTINCT model FROM usage WHERE model GLOB 'claude-*'").all() as { model: string }[])
    .map(({ model }) => /^claude-([a-z]+)-(\d+)-(\d+)$/.exec(model))
    .filter((match) => match !== null);
  return Object.fromEntries(
    Object.entries(agents["Claude Code"]).map(([name, model]) => {
      const versions = seen.filter(([, alias]) => alias === model.id).map(([, , major, minor]) => [+major, +minor]);
      const newest = versions.sort((a, b) => b[0] - a[0] || b[1] - a[1])[0];
      return [newest ? `${name.split(" ")[0]} ${newest.join(".")}` : name, model];
    }),
  );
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
  "Claude Code": claude(),
  Antigravity: antigravity() ?? agents.Antigravity,
  Codex: codex() ?? agents.Codex,
});

export { askAntigravity, catalog };
