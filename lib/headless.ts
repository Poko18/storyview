import "server-only";
import { spawn } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { launch, named, namedAgy, namedCodex, type narrate, transcript } from "@/lib/agent";
import { defaultAgent } from "@/lib/agents";
import { saveCodexLimitsFromTranscript, saveLimits, saveUsage } from "@/lib/usage";

// Runs an agent outside a terminal, in `place`, so its session can be continued later. What it does is told
// as it goes and each tool call counted; its last message is returned.
async function headless(run: {
  place: string;
  prompt: string;
  session: string;
  agent?: string;
  model: string;
  effort: string;
  edits?: boolean;
  label: string;
  signal: AbortSignal;
  told: ReturnType<typeof narrate>;
  used: (tools: number, last: string) => void;
  onSession?: (id: string) => void;
}) {
  const agent = run.agent ?? defaultAgent;
  const agy = agent === "Antigravity";
  const codex = agent === "Codex";
  const { command, flags, env, settingsFile } = await launch(run.model, run.effort, run.edits, agent, run.place);
  const args = agy
    ? [...flags, "--output-format", "stream-json", "-p", run.prompt]
    : codex
      ? ["exec", "--json", "--skip-git-repo-check", "--ignore-user-config", ...flags, run.prompt]
      : [...flags, "--session-id", run.session, "--output-format", "stream-json", "--verbose", "-p", run.prompt];
  const child = spawn(command, args, {
    cwd: run.place,
    env,
    signal: run.signal,
    stdio: ["ignore", "pipe", "pipe"],
  });
  // A stop ends the process, and `close` below reports it. Without a listener the stop would throw here.
  child.on("error", () => {});
  let tools = 0;
  let rest = "";
  let result = "";
  let complaint = "";
  let sessionId = agy || codex ? "" : run.session;
  // Antigravity streams response text across multiple ACTIVE deltas before DONE; collect per step to narrate cleanly.
  const buffered = new Map<number, string>();
  child.stdout!.setEncoding("utf8");
  child.stderr!.setEncoding("utf8");
  child.stderr!.on("data", (text) => (complaint = (complaint + text).slice(-2000)));
  child.stdout!.on("data", (chunk) => {
    const rows = (rest + chunk).split("\n");
    rest = rows.pop() ?? "";
    for (const row of rows) {
      let said;
      try {
        said = JSON.parse(row);
      } catch {
        continue;
      }
      if (agy) {
        if (said.event === "init" && said.conversation_id) {
          sessionId = String(said.conversation_id);
          run.onSession?.(sessionId);
        }
        if (said.event === "step_update" && said.step_update) {
          const step = said.step_update;
          if (step.step_type === "tool" && step.state === "DONE") {
            const label = namedAgy(step.tool_name ?? step.tool_info?.name ?? "tool", step.tool_info?.parameters);
            run.used(++tools, label);
            run.told.say(`> ${label}`, true);
          } else if (step.step_type === "agent_response") {
            const index = Number(step.step_index ?? 0);
            if (step.text_delta) buffered.set(index, (buffered.get(index) ?? "") + String(step.text_delta));
            if (step.state === "DONE") {
              const text = buffered.get(index);
              buffered.delete(index);
              if (text?.trim()) run.told.say(text.trimEnd());
            }
          }
        }
        if (said.event === "result" && said.result) {
          if (said.result.conversation_id && !sessionId) {
            sessionId = String(said.result.conversation_id);
            run.onSession?.(sessionId);
          }
          if (said.result.response) result = String(said.result.response);
          if (said.result.error) complaint = String(said.result.error);
        }
        continue;
      }
      if (codex) {
        if (said.type === "thread.started" && said.thread_id) {
          sessionId = String(said.thread_id);
          run.onSession?.(sessionId);
        }
        if (said.type === "item.completed" && said.item) {
          const item = said.item;
          if (item.type === "agent_message" && item.text) {
            result = String(item.text);
            if (result.trim()) run.told.say(result.trimEnd());
          } else if (item.type === "command_execution") {
            const label = namedCodex("shell", item.command);
            run.used(++tools, label);
            run.told.say(`> ${label}`, true);
          } else if (item.type === "file_change") {
            const label = namedCodex("edit", item.changes?.[0]?.path);
            run.used(++tools, label);
            run.told.say(`> ${label}`, true);
          } else if (item.type === "mcp_tool_call" || item.type === "web_search") {
            const label = namedCodex(item.tool ?? item.type, item.query ?? item.arguments);
            run.used(++tools, label);
            run.told.say(`> ${label}`, true);
          }
        }
        if ((said.type === "error" || said.type === "turn.failed") && (said.message || said.error?.message))
          complaint = String(said.message ?? said.error?.message);
        continue;
      }
      if (said.type === "result") result = String(said.result ?? "");
      if (said.type === "rate_limit_event") saveLimits(said.rate_limit_info);
      for (const block of said.type === "assistant" ? (said.message?.content ?? []) : [])
        if (block.type === "tool_use") {
          run.used(++tools, named(block));
          run.told.say(`> ${named(block)}`, true);
        } else if (block.type === "text" && block.text) run.told.say(block.text);
    }
  });
  const code = await new Promise((done) => child.on("close", done));
  if (settingsFile) void rm(settingsFile, { force: true }).catch(() => {});
  const file = sessionId ? await transcript(sessionId, agent) : undefined;
  if (file) {
    const all = await readFile(file, "utf8");
    saveUsage(run.label, sessionId, all);
    if (codex) saveCodexLimitsFromTranscript(all);
  }
  if (code !== 0) throw new Error(complaint.trim().split("\n").at(-1) || `${command} exited with ${code}.`);
  return result;
}

export { headless };
