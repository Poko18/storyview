import { db } from "./db.ts";

type Tokens = { input: number; output: number; write5m: number; write1h: number; read: number };
type Used = Tokens & { session: string; pull: string; model: string; at: string };

// Dollars per million tokens on the provider APIs, as of December 2026: input, output and a cache read.
// On Claude, a cache write costs 1.25x input (5m) or 2x input (1h); Gemini uses implicit caching (no write fee).
// ponytail: a table in the code. Read it from a setting when prices change often or other agents are added.
const prices: Record<string, { input: number; output: number; read: number }> = {
  "claude-fable-5-2": { input: 8, output: 40, read: 0.2 },
  "claude-opus-5-5": { input: 4, output: 20, read: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, read: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, read: 0.01 },
  "gemini-4-carbon": { input: 4, output: 20, read: 0.2 },
  "gemini-4-neon": { input: 3, output: 15, read: 0.15 },
  "gemini-4-hydrogen": { input: 1.5, output: 7.5, read: 0.075 },
  "gpt-6.3-astra": { input: 8, output: 40, read: 0.4 },
  "gpt-6.2-astra": { input: 8, output: 40, read: 0.4 },
  "gpt-6-astra": { input: 10, output: 50, read: 1 },
  "gpt-6.2-sol": { input: 2, output: 10, read: 0.1 },
  "gpt-6.1-sol": { input: 2, output: 10, read: 0.1 },
  "gpt-5.6-terra": { input: 2, output: 12, read: 0.2 },
  "gpt-6-luna": { input: 0.1, output: 0.5, read: 0.01 },
  "gpt-5.6-luna": { input: 0.2, output: 1.2, read: 0.02 },
};

// What the tokens would cost through the API, or nothing for a model with no known price.
function cost(model: string, tokens: Tokens) {
  const price = prices[model] ?? prices[model.replace(/-(?:low|medium|high|xhigh)$/, "")];
  if (!price) return null;
  return (
    (tokens.input * price.input +
      tokens.output * price.output +
      tokens.write5m * price.input * 1.25 +
      tokens.write1h * price.input * 2 +
      tokens.read * price.read) /
    1e6
  );
}

type Line = {
  type?: string;
  timestamp?: string;
  step_index?: number;
  status?: string;
  created_at?: string;
  model?: string;
  input_tokens?: number;
  output_tokens?: number;
  cache_read_tokens?: number;
  payload?: {
    type?: string;
    model?: string;
    response_id?: string;
    state?: { collaboration_mode?: { model?: string } };
    usage?: {
      input_tokens?: number;
      cached_input_tokens?: number;
      cache_write_input_tokens?: number;
      output_tokens?: number;
    };
  };
  message?: {
    id?: string;
    model?: string;
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      cache_read_input_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number };
    };
  };
};

// What Claude Code names the messages it writes itself, such as an error. No model answered.
const SYNTHETIC = "<synthetic>";

// Adds up a Claude Code, Antigravity or Codex transcript per model. In Claude Code one answer can be written
// as several lines that repeat its usage, so each answer counts once, with the numbers of its last line.
function tally(transcript: string) {
  const answers = new Map<string, { model: string; at: string; tokens: Tokens }>();
  let codexModel = "";
  for (const row of transcript.split("\n")) {
    let line: Line;
    try {
      line = JSON.parse(row);
    } catch {
      continue;
    }
    if (line.type === "turn_context" && line.payload?.model) codexModel = line.payload.model;
    if (line.type === "world_state" && line.payload?.state?.collaboration_mode?.model)
      codexModel = line.payload.state.collaboration_mode.model;
    if (line.type === "token_usage_record" && line.payload?.response_id && line.payload.usage) {
      const model = line.payload.model || codexModel;
      if (!model) continue;
      const usage = line.payload.usage;
      const read = usage.cached_input_tokens ?? 0;
      const write5m = usage.cache_write_input_tokens ?? 0;
      const input = Math.max(0, (usage.input_tokens ?? 0) - read - write5m);
      const output = usage.output_tokens ?? 0;
      if (input || output || read || write5m)
        answers.set(`codex:${line.payload.response_id}`, {
          model,
          at: line.timestamp ?? "",
          tokens: { input, output, write5m, write1h: 0, read },
        });
      continue;
    }
    if (line.type === "PLANNER_RESPONSE" && line.step_index !== undefined && line.model) {
      const input = line.input_tokens ?? 0;
      const output = line.output_tokens ?? 0;
      const read = line.cache_read_tokens ?? 0;
      if (input || output || read)
        answers.set(`agy:${line.step_index}`, {
          model: line.model,
          at: line.created_at ?? "",
          tokens: { input, output, write5m: 0, write1h: 0, read },
        });
      continue;
    }
    const { id, model, usage } = line.message ?? {};
    if (line.type !== "assistant" || !id || !model || model === SYNTHETIC || !usage) continue;
    const kept = usage.cache_creation;
    answers.set(id, {
      model,
      at: line.timestamp ?? "",
      tokens: {
        input: usage.input_tokens ?? 0,
        output: usage.output_tokens ?? 0,
        // With no split by lifetime, a write is counted at the five minute price.
        write5m: kept ? (kept.ephemeral_5m_input_tokens ?? 0) : (usage.cache_creation_input_tokens ?? 0),
        write1h: kept?.ephemeral_1h_input_tokens ?? 0,
        read: usage.cache_read_input_tokens ?? 0,
      },
    });
  }
  const models = new Map<string, Tokens & { at: string }>();
  for (const { model, at, tokens } of answers.values()) {
    const sum = models.get(model) ?? { input: 0, output: 0, write5m: 0, write1h: 0, read: 0, at: "" };
    for (const key of Object.keys(tokens) as (keyof Tokens)[]) sum[key] += tokens[key];
    models.set(model, { ...sum, at: at > sum.at ? at : sum.at });
  }
  return [...models].map(([model, sum]) => ({ model, ...sum }));
}

// Replaces what is stored for the session: a transcript is always counted from its start.
// `pull` names what the session worked on: "owner/repository#number", or "owner/repository@branch" for a scan.
function saveUsage(pull: string, session: string, transcript: string) {
  const save = db().prepare(
    `INSERT INTO usage (session, model, pull, input, output, write5m, write1h, read, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (session, model) DO UPDATE SET input = excluded.input, output = excluded.output,
       write5m = excluded.write5m, write1h = excluded.write1h, read = excluded.read, at = excluded.at`,
  );
  for (const row of tally(transcript))
    save.run(
      session,
      row.model, // In one case, like the reviews: a pull request opened under two spellings is still one.
      pull.toLowerCase(),
      row.input,
      row.output,
      row.write5m,
      row.write1h,
      row.read,
      row.at,
    );
}

const used = () =>
  db()
    .prepare("SELECT * FROM usage WHERE model != ? ORDER BY at DESC")
    .all(SYNTHETIC)
    .map((row) => ({ ...row }) as Used);

type Limit = { window: string; used: number; resets: number; at: string };

const upsertLimit = () =>
  db().prepare(
    `INSERT INTO limits (window, used, resets, at) VALUES (?, ?, ?, ?)
     ON CONFLICT (window) DO UPDATE SET used = excluded.used, resets = excluded.resets, at = excluded.at`,
  );

// Keeps what a `rate_limit_event` of Claude Code says: every window it names, or the one the event is about.
// A full list replaces the last one, as an account may have no session window, or no weekly one.
function saveLimits(info: unknown) {
  const said = (info ?? {}) as { rateLimitType?: string; unifiedWindows?: Record<string, unknown> };
  const save = upsertLimit();
  const now = new Date().toISOString();
  if (said.unifiedWindows)
    db()
      .prepare("DELETE FROM limits WHERE window NOT LIKE '%:%' AND window NOT IN (SELECT value FROM json_each(?))")
      .run(JSON.stringify(Object.keys(said.unifiedWindows)));
  for (const [window, value] of Object.entries(said.unifiedWindows ?? { [said.rateLimitType ?? ""]: said })) {
    const { utilization, resetsAt } = (value ?? {}) as { utilization?: unknown; resetsAt?: unknown };
    if (window && typeof utilization === "number" && typeof resetsAt === "number")
      save.run(window.slice(0, 100), Math.min(Math.max(utilization, 0), 1), Math.round(resetsAt), now);
  }
}

// Keeps what `agy usage --json` reports, stored under `antigravity:<bucket-id>`.
function saveAgyLimits(payload: unknown) {
  const groups = (payload as { command?: { data?: { groups?: { buckets?: unknown[] }[] } } })?.command?.data?.groups;
  if (!Array.isArray(groups)) return;
  const save = upsertLimit();
  const now = new Date().toISOString();
  for (const group of groups)
    for (const raw of group.buckets ?? []) {
      const { id, remaining_fraction, reset_time } = (raw ?? {}) as {
        id?: unknown;
        remaining_fraction?: unknown;
        reset_time?: unknown;
      };
      if (typeof id !== "string" || !id || typeof remaining_fraction !== "number") continue;
      const resets = typeof reset_time === "string" && reset_time ? Math.round(Date.parse(reset_time) / 1000) || 0 : 0;
      save.run(`antigravity:${id.slice(0, 80)}`, Math.min(Math.max(1 - remaining_fraction, 0), 1), resets, now);
    }
}

// Keeps what a Codex rollout `rate_limits` object reports, stored under `codex:<window>`.
function saveCodexLimits(payload: unknown) {
  const limitsObj = (payload ?? {}) as {
    primary?: { used_percent?: unknown; window_minutes?: unknown; resets_at?: unknown } | null;
    secondary?: { used_percent?: unknown; window_minutes?: unknown; resets_at?: unknown } | null;
  };
  const save = upsertLimit();
  const now = new Date().toISOString();
  for (const bucket of [limitsObj.primary, limitsObj.secondary]) {
    if (!bucket || typeof bucket.used_percent !== "number" || typeof bucket.window_minutes !== "number") continue;
    const key =
      bucket.window_minutes <= 360 ? "five_hour" : bucket.window_minutes <= 10800 ? "weekly" : "monthly";
    const resets = typeof bucket.resets_at === "number" ? Math.round(bucket.resets_at) : 0;
    save.run(`codex:${key}`, Math.min(Math.max(bucket.used_percent / 100, 0), 1), resets, now);
  }
}

// Reads the newest `rate_limits` entry out of a Codex rollout JSONL and saves it.
function saveCodexLimitsFromTranscript(transcript: string) {
  let latest: unknown;
  for (const row of transcript.split("\n")) {
    if (!row.includes('"rate_limits"')) continue;
    try {
      const parsed = JSON.parse(row) as { type?: string; payload?: { type?: string; rate_limits?: unknown } };
      if (parsed.type === "event_msg" && parsed.payload?.type === "token_count" && parsed.payload.rate_limits)
        latest = parsed.payload.rate_limits;
    } catch {}
  }
  if (latest) saveCodexLimits(latest);
}

const limits = (provider?: "claude" | "antigravity" | "codex") => {
  const all = (db().prepare("SELECT * FROM limits ORDER BY window").all() as Limit[]).map((row) => ({ ...row }));
  if (provider === "claude") return all.filter((row) => !row.window.includes(":"));
  if (provider === "antigravity" || provider === "codex") {
    const prefix = `${provider}:`;
    return all
      .filter((row) => row.window.startsWith(prefix))
      .map((row) => ({ ...row, window: row.window.slice(prefix.length) }));
  }
  return all;
};

export { cost, limits, saveAgyLimits, saveCodexLimits, saveCodexLimitsFromTranscript, saveLimits, saveUsage, tally, used };
export type { Limit, Tokens, Used };
