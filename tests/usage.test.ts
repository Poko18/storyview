import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { cost, saveUsage, tally, used } = await import("../lib/usage.ts");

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
  assert.equal(cost("some-other-model", million), null);
});

test("saving a session again replaces its numbers", () => {
  const pull = { owner: "acme", repository: "api", number: 7 };
  saveUsage(pull, "s1", transcript);
  saveUsage(pull, "s1", transcript);
  assert.equal(used().length, 1);
  assert.equal(used()[0].output, 150);
  assert.equal(used()[0].pull, "acme/api#7");
});
