import assert from "node:assert/strict";
import { test } from "node:test";
import { QUERY_MAX, retried, scopes, unique } from "../lib/search.ts";

test("owners are split into as few queries as fit in GitHub's 256 characters", () => {
  const fixed = "is:pr sort:updated-desc updated:2026-09-13..2026-10-06";
  const owners = Array.from({ length: 40 }, (_, index) => `organization-number-${index}`);
  const groups = scopes(owners, fixed);
  assert.ok(groups.length > 1);
  for (const group of groups) assert.ok(`${fixed} ${group}`.length <= QUERY_MAX, group);
  assert.deepEqual(groups.join(" ").split(" "), owners.map((owner) => `user:${owner}`));

  assert.deepEqual(scopes(["acme", "you"], fixed), ["user:acme user:you"]);
  assert.deepEqual(scopes([], fixed), []);
});

test("a pull request a later page brings again is kept once", () => {
  const nodes = [{ id: "a", n: 1 }, { id: "b", n: 1 }, { id: "a", n: 2 }];
  assert.deepEqual(unique(nodes), [{ id: "a", n: 2 }, { id: "b", n: 1 }]);
});

test("a page GitHub fails for a moment is asked again, a lasting or real failure is not hidden", async () => {
  const failing = (errors: Error[], answer = "page") => {
    let calls = 0;
    const ask = async () => {
      const error = errors[calls++];
      if (error) throw error;
      return answer;
    };
    return { ask, calls: () => calls };
  };

  const gateway = new Error("GitHub: Bad Gateway", { cause: 502 });
  const twice = failing([gateway, new Error("GitHub: Gateway Timeout", { cause: 504 })]);
  assert.equal(await retried(twice.ask, 0), "page");
  assert.equal(twice.calls(), 3);

  const limited = failing([new Error("GitHub: You have exceeded a secondary rate limit")]);
  await assert.rejects(retried(limited.ask, 0), /secondary rate limit/);
  assert.equal(limited.calls(), 1);

  const network = failing([new TypeError("fetch failed")]);
  assert.equal(await retried(network.ask, 0), "page");

  const down = failing([gateway, gateway, gateway, gateway]);
  await assert.rejects(retried(down.ask, 0), /Bad Gateway/);
  assert.equal(down.calls(), 3);

  const token = failing([new Error("GitHub: Bad credentials", { cause: 401 })]);
  await assert.rejects(retried(token.ask, 0), /Bad credentials/);
  assert.equal(token.calls(), 1);
});
