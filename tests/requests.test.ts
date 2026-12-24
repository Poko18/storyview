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

test("another account starts over, so its backlog is not announced", () => {
  record([request("acme/api#1")], "ana");
  assert.deepEqual(record([request("acme/api#1"), request("acme/api#5")], "ana"), [request("acme/api#5")]);
  dismiss("acme/api#1");
  assert.deepEqual(record([request("other/web#1"), request("other/web#2")], "ben"), []);
  assert.deepEqual(record([request("other/web#1"), request("other/web#2"), request("other/web#3")], "ben"), [
    request("other/web#3"),
  ]);

  // Back again, it is compared with what it had: one came in meanwhile, and the bell holds what you had not dealt with.
  assert.deepEqual(record([request("acme/api#1"), request("acme/api#5"), request("acme/api#6")], "ana"), [
    request("acme/api#6"),
  ]);
  assert.deepEqual(waiting().map((row) => row.pull).toSorted(), ["acme/api#5", "acme/api#6"]);
});
