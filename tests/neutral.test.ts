import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// Storyview is for any team: no team's own names or paths in what it ships.
test("the code names no one team", () => {
  const files = ["app", "components", "lib", "skills"].flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: "utf8" }).map((file) => join(dir, file)),
  );
  const named = files.filter(
    (file) => /\.(tsx?|md|css)$/.test(file) && /cryo|ccrefine|pyocloud/i.test(readFileSync(file, "utf8")),
  );
  assert.deepEqual(named, []);
});
