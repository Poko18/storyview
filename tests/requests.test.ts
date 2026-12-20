import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { dismiss, record, requested, waiting } = await import("../lib/requests.ts");

const request = (pull: string) => ({ pull, title: "Fix it", author: "ana", url: "https://example.test", at: "t" });

test("requests are announced when they arrive, not when the app first looks", () => {
  assert.deepEqual(record([request("acme/api#1")]), []);
  assert.deepEqual(waiting(), []);

  assert.deepEqual(record([request("acme/api#1"), request("acme/api#2")]), [request("acme/api#2")]);
  assert.deepEqual(record([request("acme/api#1"), request("acme/api#2")]), []);
  assert.deepEqual(waiting(), [request("acme/api#2")]);

  dismiss("acme/api#2");
  assert.deepEqual(waiting(), []);
  // The sidebar lists what is requested, also what the bell no longer shows.
  assert.deepEqual(requested(), [request("acme/api#1"), request("acme/api#2")]);
});

test("a request that went away and comes back is announced again", () => {
  record([]);
  assert.deepEqual(record([request("acme/api#2")]), [request("acme/api#2")]);
});

test("a request that is still open keeps its newest title", () => {
  record([request("acme/api#3")]);
  record([{ ...request("acme/api#3"), title: "Fix it, take two" }]);
  assert.equal(requested().find((row) => row.pull === "acme/api#3")?.title, "Fix it, take two");
});
