import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { cost, limits, saveAgyLimits, saveCodexLimitsFromTranscript, saveLimits, saveUsage, tally, used } = await import(
  "../lib/usage.ts"
);

const answer = (id: string, model: string, usage: object, timestamp = "2026-12-09T10:00:00Z") =>
  JSON.stringify({ type: "assistant", timestamp, message: { id, model, usage } });
const transcript = [
  JSON.stringify({ type: "user", message: { content: "hi" } }),
  // The same answer on two lines counts once.
  answer("a", "claude-opus-5-5", { input_tokens: 10, output_tokens: 5 }),
  answer("a", "claude-opus-5-5", { input_tokens: 10, output_tokens: 100, cache_read_input_tokens: 1000 }),
  answer(
    "b",
    "claude-opus-5-5",
    {
      input_tokens: 1,
      output_tokens: 50,
      cache_creation_input_tokens: 300,
      cache_creation: { ephemeral_5m_input_tokens: 100, ephemeral_1h_input_tokens: 200 },
    },
    "2026-12-09T11:00:00Z",
  ),
  "not json",
].join("\n");

test("a transcript adds up per model, each answer once", () => {
  assert.deepEqual(tally(transcript), [
    {
      model: "claude-opus-5-5",
      input: 11,
      output: 150,
      write5m: 100,
      write1h: 200,
      read: 1000,
      at: "2026-12-09T11:00:00Z",
    },
  ]);
});

test("the cost follows the price of each kind of token", () => {
  const million = { input: 1e6, output: 1e6, write5m: 1e6, write1h: 1e6, read: 1e6 };
  // Opus 5.5: 4 in, 20 out, 5 for a short write, 8 for a long one, 0.2 for a read.
  assert.equal(cost("claude-opus-5-5", million), 37.2);
  // Gemini 4 Neon (effort-suffixed slug): 3 in, 15 out, 0.15 cache read, no cache writes.
  assert.equal(cost("gemini-4-neon-medium", { input: 1e6, output: 1e6, write5m: 0, write1h: 0, read: 1e6 }), 18.15);
  assert.equal(cost("gemini-4-carbon-high", { input: 1e6, output: 1e6, write5m: 0, write1h: 0, read: 1e6 }), 24.2);
  assert.equal(cost("gemini-4-hydrogen-xhigh", { input: 1e6, output: 1e6, write5m: 0, write1h: 0, read: 1e6 }), 9.075);
  assert.equal(cost("gpt-6.3-astra", { input: 1e6, output: 1e6, write5m: 0, write1h: 0, read: 1e6 }), 48.4);
  assert.equal(cost("gpt-6-luna", { input: 1e6, output: 1e6, write5m: 0, write1h: 0, read: 1e6 }), 0.61);
  assert.equal(cost("some-other-model", million), null);
});

test("saving a session again replaces its numbers", () => {
  const pull = "acme/api#7";
  saveUsage(pull, "s1", transcript);
  saveUsage(pull, "s1", transcript);
  assert.equal(used().length, 1);
  assert.equal(used()[0].output, 150);
  assert.equal(used()[0].pull, "acme/api#7");
});

test("an Antigravity transcript adds up PLANNER_RESPONSE steps per model", () => {
  const agyTranscript = [
    JSON.stringify({ step_index: 0, source: "USER_EXPLICIT", type: "USER_INPUT", status: "DONE", content: "review" }),
    JSON.stringify({
      step_index: 1,
      source: "MODEL",
      type: "PLANNER_RESPONSE",
      status: "DONE",
      created_at: "2026-12-18T10:00:00Z",
      model: "gemini-4-neon-high",
      input_tokens: 1000,
      cache_read_tokens: 200,
      output_tokens: 50,
    }),
    JSON.stringify({
      step_index: 3,
      source: "MODEL",
      type: "PLANNER_RESPONSE",
      status: "DONE",
      created_at: "2026-12-18T10:01:00Z",
      model: "gemini-4-neon-high",
      input_tokens: 500,
      cache_read_tokens: 1200,
      output_tokens: 150,
    }),
  ].join("\n");
  assert.deepEqual(tally(agyTranscript), [
    {
      model: "gemini-4-neon-high",
      input: 1500,
      output: 200,
      write5m: 0,
      write1h: 0,
      read: 1400,
      at: "2026-12-18T10:01:00Z",
    },
  ]);
});

test("Claude and Antigravity subscription limits stay separated by provider", () => {
  saveLimits({ unifiedWindows: { five_hour: { utilization: 0.25, resetsAt: 1800000000 } } });
  saveAgyLimits({
    command: {
      name: "usage",
      data: {
        groups: [
          {
            name: "Gemini Models",
            buckets: [
              { id: "gemini-5h", remaining_fraction: 0.85, reset_time: "2026-12-18T15:00:00Z" },
              { id: "gemini-weekly", remaining_fraction: 1 },
            ],
          },
        ],
      },
    },
  });
  assert.equal(limits("claude").length, 1);
  assert.equal(limits("claude")[0].window, "five_hour");
  const agy = limits("antigravity");
  assert.equal(agy.length, 2);
  assert.equal(agy[0].window, "gemini-5h");
  assert.ok(Math.abs(agy[0].used - 0.15) < 1e-9);
  assert.equal(agy[1].window, "gemini-weekly");
  assert.equal(agy[1].used, 0);
  assert.equal(agy[1].resets, 0);

  const codexRollout = [
    JSON.stringify({ type: "turn_context", payload: { model: "gpt-6-luna" } }),
    JSON.stringify({
      type: "token_usage_record",
      timestamp: "2026-12-18T12:00:00Z",
      payload: {
        response_id: "resp_1",
        usage: { input_tokens: 10000, cached_input_tokens: 6000, cache_write_input_tokens: 0, output_tokens: 200 },
      },
    }),
    // Duplicate response_id is counted once.
    JSON.stringify({
      type: "token_usage_record",
      timestamp: "2026-12-18T12:00:01Z",
      payload: {
        response_id: "resp_1",
        usage: { input_tokens: 10000, cached_input_tokens: 6000, cache_write_input_tokens: 0, output_tokens: 200 },
      },
    }),
    JSON.stringify({
      type: "event_msg",
      payload: {
        type: "token_count",
        rate_limits: {
          primary: { used_percent: 12, window_minutes: 300, resets_at: 1800001000 },
          secondary: { used_percent: 45, window_minutes: 10080, resets_at: 1800500000 },
        },
      },
    }),
  ].join("\n");
  assert.deepEqual(tally(codexRollout), [
    {
      model: "gpt-6-luna",
      input: 4000,
      output: 200,
      write5m: 0,
      write1h: 0,
      read: 6000,
      at: "2026-12-18T12:00:01Z",
    },
  ]);
  saveCodexLimitsFromTranscript(codexRollout);
  const codexLimits = limits("codex");
  assert.equal(codexLimits.length, 2);
  assert.equal(codexLimits[0].window, "five_hour");
  assert.ok(Math.abs(codexLimits[0].used - 0.12) < 1e-9);
  assert.equal(codexLimits[1].window, "weekly");
  assert.ok(Math.abs(codexLimits[1].used - 0.45) < 1e-9);
});

test("an account's full list of Claude windows replaces the last one, and leaves other providers alone", () => {
  saveLimits({ unifiedWindows: { five_hour: { utilization: 0.5, resetsAt: 1800000000 } } });
  saveLimits({ rateLimitType: "seven_day", utilization: 0.1, resetsAt: 1800000000 });
  assert.deepEqual(limits("claude").map((row) => row.window).toSorted(), ["five_hour", "seven_day"]);
  saveLimits({ unifiedWindows: { seven_day: { utilization: 0.38, resetsAt: 1800000000 } } });
  assert.deepEqual(limits("claude").map((row) => row.window), ["seven_day"]);
  assert.ok(limits("antigravity").length > 0);
});

test("a message Claude Code wrote itself is no model's", () => {
  assert.deepEqual(tally(answer("s", "<synthetic>", { input_tokens: 0, output_tokens: 0 })), []);
});
