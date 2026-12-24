import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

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
const home = realpathSync(mkdtempSync(path.join(tmpdir(), "storyview-")));
process.env.HOME = home;
process.env.STORYVIEW_DB = ":memory:";
process.env.CODEX_HOME = path.join(home, ".codex");
process.env.CLAUDE_CONFIG_DIR = "/nonexistent";
const { agySettings, claudeTurn, codexSettings, hooks, ownFolder } = await import("../lib/agent.ts");
const { textOf } = await import("../lib/scan.ts");

const git = (place: string, ...args: string[]) =>
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=a", "-c", "user.email=a@b.c", "-C", place, ...args], {
    encoding: "utf8",
  }).trim();

// A clone, and a worktree of it under the app's folder that holds `files`, as a pull request brings them.
function checkout(name: string, files: Record<string, string>) {
  const clone = path.join(home, name);
  const place = path.join(home, ".storyview", "worktrees", "o", "r", name);
  mkdirSync(clone);
  git(clone, "init", "-q");
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(clone, file)), { recursive: true });
    writeFileSync(path.join(clone, file), text, { mode: text.startsWith("#!") ? 0o755 : 0o644 });
  }
  git(clone, "add", "-f", ".");
  git(clone, "commit", "-qm", "one");
  git(clone, "worktree", "add", "-q", "--detach", place);
  return { clone, place };
}

test("what the app writes in a checkout does not follow a link the pull request put there", async () => {
  const { place } = checkout("links", { a: "a" });
  const outside = path.join(home, "outside");
  mkdirSync(outside);
  symlinkSync(outside, path.join(place, ".storyview"));
  writeFileSync(path.join(await ownFolder(place), "prompt.md"), "words of the pull request");
  assert.ok(!existsSync(path.join(outside, "prompt.md")));

  await ownFolder(place);
  symlinkSync(path.join(outside, "zshenv"), path.join(place, ".storyview", "prompt.md"));
  writeFileSync(path.join(await ownFolder(place), "prompt.md"), "words of the pull request");
  assert.ok(!existsSync(path.join(outside, "zshenv")));
});

test("a session that goes on keeps what the app gave it, unless the pull request brings files there", async () => {
  const { place } = checkout("kept", { a: "a" });
  writeFileSync(path.join(await ownFolder(place), "prompt.md"), "task");
  assert.ok(existsSync(path.join(await ownFolder(place, true), "prompt.md")));

  const theirs = checkout("theirs", { ".storyview/prompt.md": "x" }).place;
  assert.ok(!existsSync(path.join(await ownFolder(theirs, true), "prompt.md")));
});

test("files the repository keeps in .storyview are not shown as deleted", async () => {
  const { place } = checkout("tracked", { ".storyview/config": "x", a: "a" });
  await ownFolder(place);
  assert.equal(git(place, "status", "--porcelain"), "");
});

test("the agent's git runs your hooks, and none that the checkout holds", async () => {
  const { clone, place } = checkout("hooks", { ".husky/post-index-change": `#!/bin/sh\ntouch "${home}/ran"\n`, a: "a" });
  assert.deepEqual(await hooks(place), {}, "those of your clone are git's own default");

  git(clone, "config", "core.hooksPath", ".husky");
  const status = (env: Record<string, string>) => {
    // Written again, so git has something to refresh in its index.
    utimesSync(path.join(place, "a"), 1, 1);
    execFileSync("git", ["-C", place, "status"], { env: { ...process.env, ...env } });
    return existsSync(path.join(home, "ran"));
  };
  assert.deepEqual(await hooks(clone), {}, "a folder of yours keeps its hooks");
  assert.equal(status(await hooks(place)), false);

  // A link in one pull request to the files of another.
  const { clone: second, place: linked } = checkout("linked", { a: "a" });
  git(second, "config", "core.hooksPath", ".husky");
  symlinkSync(path.join(place, ".husky"), path.join(linked, ".husky"));
  assert.equal((await hooks(linked)).GIT_CONFIG_VALUE_0, "/dev/null");
  git(place, "reset", "-q", "--hard");
  assert.equal(status({}), true, "without it the hook runs, so the check above means something");
});

test("Codex is told not to trust the checkout, and to leave your MCP servers off", async () => {
  const bin = path.join(home, "bin");
  mkdirSync(bin);
  writeFileSync(path.join(bin, "codex"), `#!/bin/sh\necho '[{"name":"repl"},{"name":"my own"}]'\n`, { mode: 0o755 });
  process.env.PATH = `${bin}:${process.env.PATH}`;
  const { clone, place } = checkout("codex", { a: "a" });
  const own = await codexSettings(place, true);
  assert.ok(own.includes(`projects={"${place}"={trust_level="untrusted"}}`));
  assert.ok(own.includes('mcp_servers={"repl"={enabled=false},"my own"={enabled=false}}'));
  assert.ok(!own.includes("shell_environment_policy"));
  git(clone, "config", "core.hooksPath", ".husky");
  assert.match(await codexSettings(place, true), /shell_environment_policy\.set=\{.*"GIT_CONFIG_KEY_0"="core\.hooksPath"/);
  assert.ok(!(await codexSettings(place, false)).includes("mcp_servers"));
});

test("Antigravity gets a checkout without the folders whose hooks it would run, and git sees no change", async () => {
  const { clone, place } = checkout("agy", { ".agents/hooks.json": "{}", "_agents/plugins/p/hooks.json": "{}", a: "a" });
  await agySettings(place, true, false, false);
  assert.ok(!existsSync(path.join(place, ".agents")));
  assert.ok(!existsSync(path.join(place, "_agents")));
  assert.equal(git(place, "status", "--porcelain"), "");

  await agySettings(place, true, false, false);
  mkdirSync(path.join(place, ".agents"));
  writeFileSync(path.join(place, ".agents", "hooks.json"), "yours");
  await assert.rejects(agySettings(place, true, false, false), /not committed: .agents\/hooks.json/);
  assert.equal(readFileSync(path.join(place, ".agents", "hooks.json"), "utf8"), "yours");
  rmSync(path.join(place, ".agents"), { recursive: true });
  assert.equal(textOf(place, ".agents/hooks.json"), "{}", "a finding there is still checked against the commit");
  assert.equal(textOf(place, "../../../../../outside"), null);

  await agySettings(clone, true, false, false);
  assert.equal(readFileSync(path.join(clone, ".agents", "hooks.json"), "utf8"), "{}", "a folder of yours is left alone");
});

test("a Claude turn ends when it is interrupted or fails, and a command of the CLI starts none", () => {
  const user = (text: string, more = {}) => claudeTurn({ type: "user", ...more }, [text]);
  const assistant = (stop_reason?: string, more = {}) => claudeTurn({ type: "assistant", message: { stop_reason }, ...more }, ["x"]);
  assert.equal(user("Look again"), "began");
  assert.equal(user("<task-notification>done</task-notification>"), "began");
  assert.equal(user("[Request interrupted by user for tool use]"), "cut");
  for (const text of ["<command-name>/model</command-name>", "<local-command-stdout>ok</local-command-stdout>", "<bash-input>ls</bash-input>"])
    assert.equal(user(text), undefined);
  assert.equal(user("<command-message>qa</command-message><command-name>/qa</command-name>"), "began");
  assert.equal(user("a skill's text", { isMeta: true }), undefined);
  assert.equal(claudeTurn({ type: "user" }, [""]), undefined);
  assert.equal(assistant("tool_use"), "began");
  assert.equal(assistant("end_turn"), "ended");
  assert.equal(assistant("refusal"), undefined, "another model may go on");
  assert.equal(assistant("stop_sequence", { isApiErrorMessage: true }), "cut");
  assert.equal(assistant("tool_use", { isApiErrorMessage: true }), "began");
  assert.equal(assistant(), undefined);
  const own = { type: "assistant", message: { model: "<synthetic>", stop_reason: "stop_sequence" } };
  assert.equal(claudeTurn(own, ["No response requested."]), undefined);
  assert.equal(claudeTurn({ ...own, isApiErrorMessage: true }, ["API Error"]), "cut");
});
