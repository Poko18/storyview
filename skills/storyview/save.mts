// Saves a review written with the Storyview skill to the local app, records the session that wrote it, and
// prints the link to its page.
//   node --experimental-strip-types --no-warnings save.mts <owner>/<repository>#<number> --agent claude|antigravity|codex [--effort High]
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

const { answer, fitted } = await import("../../lib/agent-output.ts");
const { agents } = await import("../../lib/agents.ts");
const { appendLog } = await import("../../lib/db.ts");
const { parse } = await import("../../lib/diff.ts");
const { keepShots, reviewFile, saveReview } = await import("../../lib/review.ts");

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { agent: { type: "string", default: "claude" }, effort: { type: "string", default: "Medium" } },
});
const named = positionals[0]?.match(/^([\w.-]+)\/([\w.-]+)#(\d+)$/);
if (!named || !["claude", "antigravity", "codex"].includes(values.agent!)) {
  console.error("Usage: save.mts <owner>/<repository>#<number> --agent claude|antigravity|codex");
  process.exit(2);
}
const pull = { owner: named[1], repository: named[2], number: Number(named[3]) };
const gh = (...args: string[]) => execFileSync("gh", args, { encoding: "utf8", maxBuffer: 100_000_000 });

// The diff as GitHub shows it: the review may only point at lines in it.
const lines = Object.fromEntries(
  gh("api", `repos/${pull.owner}/${pull.repository}/pulls/${pull.number}/files`, "--paginate", "--jq", ".[]")
    .split("\n")
    .filter(Boolean)
    .map((row) => JSON.parse(row) as { filename: string; patch?: string })
    .map((file) => [file.filename, file.patch ? parse(file.patch) : []]),
);
const head = gh(
  "pr",
  "view",
  String(pull.number),
  "-R",
  `${pull.owner}/${pull.repository}`,
  "--json",
  "headRefOid",
  "-q",
  ".headRefOid",
).trim();

// The files in a folder tree whose name passes `keep`, the newest first.
function newest(folder: string, keep: (name: string) => boolean) {
  const found: { file: string; at: number }[] = [];
  const walk = (place: string) => {
    for (const entry of readdirSync(place, { withFileTypes: true })) {
      const file = path.join(place, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (keep(entry.name)) found.push({ file, at: statSync(file).mtimeMs });
    }
  };
  try {
    walk(folder);
  } catch {}
  return found.toSorted((a, b) => b.at - a.at).map((item) => item.file);
}

// This session: the newest transcript of a session that runs in this folder.
const folder = process.cwd();
const claude = values.agent === "claude";
const agy = values.agent === "antigravity";
const home = (variable: string, name: string) => process.env[variable] || path.join(homedir(), name);
const transcript = claude
  ? [/[^\w]/g, /[^a-zA-Z0-9]/g]
      .flatMap((odd) =>
        newest(path.join(home("CLAUDE_CONFIG_DIR", ".claude"), "projects", folder.replace(odd, "-")), (name) =>
          name.endsWith(".jsonl"),
        ),
      )
      .at(0)
  : agy
    ? newest(path.join(homedir(), ".gemini", "antigravity-cli", "brain"), (name) => name === "transcript.jsonl").find(
        (file) => readFileSync(file, "utf8").includes(folder),
      )
    : newest(path.join(home("CODEX_HOME", ".codex"), "sessions"), (name) => name.startsWith("rollout-")).find((file) =>
        readFileSync(file, "utf8")
          .slice(0, 4000)
          .includes(`"cwd":${JSON.stringify(folder)}`),
      );
const session = agy
  ? transcript?.match(/\/brain\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//)?.[1]
  : transcript?.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/)?.[1];
const used = transcript
  ? readFileSync(transcript, "utf8")
      .match(agy ? /"model":"(gemini-[\w-]+)"/g : /"model":"(claude-[\w-]+)"/g)
      ?.at(-1)
  : undefined;
const slug = used?.match(/"model":"([^"]+)"/)?.[1];
const agyEffort = slug?.match(/-(low|medium|high|xhigh)$/)?.[1];
const effort = agyEffort
  ? agyEffort === "xhigh"
    ? "XHigh"
    : agyEffort[0].toUpperCase() + agyEffort.slice(1)
  : values.effort![0].toUpperCase() + values.effort!.slice(1).toLowerCase();
const agentName = claude ? "Claude Code" : agy ? "Antigravity" : "Codex";
const model = claude
  ? (Object.entries(agents["Claude Code"]).find(([, alias]) => used?.includes(`-${alias}-`))?.[0] ?? "Opus 5.5")
  : agy
    ? (Object.entries(agents.Antigravity).find(([, prefix]) => slug?.startsWith(prefix))?.[0] ?? "Gemini 4 Neon")
    : "";

let review;
try {
  review = fitted(answer(readFileSync(reviewFile(pull), "utf8")), lines, keepShots(pull));
} catch (error) {
  console.error(`Not saved: ${error instanceof Error ? error.message : error} (${reviewFile(pull)})`);
  process.exit(1);
}
saveReview(pull, {
  ...review,
  agent: agentName,
  model,
  effort: effort.toLowerCase(),
  createdAt: new Date().toISOString(),
  head: head.slice(0, 7),
});
appendLog(
  pull,
  JSON.stringify({
    kind: "note",
    text: `Reviewed with the Storyview skill in ${agentName}, in ${folder}`,
  }),
);
// A Claude Code or Antigravity session the app can open again in its folder. Codex's is told how to go on with.
if (session && (claude || agy))
  appendLog(
    pull,
    JSON.stringify({
      kind: "run",
      text: JSON.stringify({ agent: agentName, model, effort, id: session, folder }),
    }),
  );
if (session && !claude && !agy)
  appendLog(pull, JSON.stringify({ kind: "note", text: `To go on with it: cd ${folder} && codex resume ${session}` }));
appendLog(pull, JSON.stringify({ kind: "done", text: "Review saved." }));

const app = (process.env.STORYVIEW_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
console.log(`Saved. ${app}/pulls/${pull.owner}/${pull.repository}/${pull.number}`);
