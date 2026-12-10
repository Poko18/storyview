import "server-only";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { launch, named, type narrate, transcript } from "@/lib/agent";
import { saveLimits, saveUsage } from "@/lib/usage";

// Claude Code outside a terminal, in `place`, with the session id given so it can be continued later. What it
// does is told as it goes and each tool call counted; its last message is returned.
async function headless(run: {
  place: string;
  prompt: string;
  session: string;
  model: string;
  effort: string;
  edits?: boolean;
  label: string;
  signal: AbortSignal;
  told: ReturnType<typeof narrate>;
  used: (tools: number, last: string) => void;
}) {
  const { command, flags, env } = await launch(run.model, run.effort, run.edits);
  const child = spawn(
    command,
    [...flags, "--session-id", run.session, "--output-format", "stream-json", "--verbose", "-p", run.prompt],
    { cwd: run.place, env, signal: run.signal, stdio: ["ignore", "pipe", "pipe"] },
  );
  // A stop ends the process, and `close` below reports it. Without a listener the stop would throw here.
  child.on("error", () => {});
  let tools = 0;
  let rest = "";
  let result = "";
  let complaint = "";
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
  const file = await transcript(run.session);
  if (file) saveUsage(run.label, run.session, await readFile(file, "utf8"));
  if (code !== 0) throw new Error(complaint.trim().split("\n").at(-1) || `claude exited with ${code}.`);
  return result;
}

export { headless };
