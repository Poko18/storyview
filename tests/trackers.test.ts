import assert from "node:assert/strict";
import { test } from "node:test";

process.env.STORYVIEW_DB = ":memory:";
const { publicTrackers, saveTracker, trackerFor, trackerForOwner, trackers } = await import("../lib/trackers.ts");

const base = {
  name: "Acme",
  site: "https://acme.atlassian.net/",
  email: "me@acme.test",
  token: "t0k",
  repositories: ["acme/*"],
};

test("a tracker keeps its token when saved again without one, and never shows it", () => {
  saveTracker(base);
  const [saved] = trackers();
  assert.equal(saved.site, "https://acme.atlassian.net");
  assert.equal(saved.key, "[A-Z][A-Z0-9]+-\\d+");
  assert.equal(saved.sprintField, "customfield_10020");
  saveTracker({ ...saved, token: "", name: "Acme 2" });
  assert.equal(trackers()[0].token, "t0k");
  assert.equal(trackers()[0].name, "Acme 2");
  assert.equal(publicTrackers()[0].tokenSet, true);
  assert.equal(JSON.stringify(publicTrackers()).includes("t0k"), false);
});

test("a saved token is not sent to another site", () => {
  const [saved] = trackers();
  assert.throws(() => saveTracker({ ...saved, token: "", site: "https://other.test" }), /same site/i);
  assert.equal(trackers()[0].token, "t0k");
});

test("a tracker without a token, or with a bad site, field, key or board, is refused", () => {
  assert.throws(() => saveTracker({ ...base, token: "" }), /token/i);
  assert.throws(() => saveTracker({ ...base, site: "http://x" }), /https/i);
  assert.throws(() => saveTracker({ ...base, sprintField: "sprint" }), /customfield/i);
  assert.throws(() => saveTracker({ ...base, board: -1 }), /board/i);
  assert.throws(() => saveTracker({ ...base, key: "(" }), /key/i);
  assert.throws(() => saveTracker({ ...base, email: "me" }), /email/i);
});

test("the tracker of a repository, and of an owner for the sprint", () => {
  assert.equal(trackerFor("acme/app")?.name, "Acme 2");
  assert.equal(trackerFor("else/app"), undefined);
  assert.equal(trackerForOwner("acme"), undefined);
  saveTracker({ ...base, name: "Board", board: 7 });
  assert.equal(trackerForOwner("acme")?.name, "Board");
  assert.equal(trackerForOwner(undefined)?.name, "Board");
  assert.equal(trackerForOwner("else"), undefined);
});
