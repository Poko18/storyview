import assert from "node:assert/strict";
import { test } from "node:test";

const { artifacts, sandboxed } = await import("../lib/artifacts.ts");

function answer(status: number, body: unknown) {
  const asked: { url: string; auth: string }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    asked.push({ url, auth: String((init?.headers as Record<string, string>)?.Authorization) });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return asked;
}

test("a pull request's artifacts for its head commit, Markdown and HTML", async () => {
  const asked = answer(200, [
    {
      id: 9,
      number: 1,
      name: "Plan",
      type: "generic",
      body: "# Plan",
      html_url: "https://github.com/a/b/pull/3/artifacts/1",
    },
    {
      id: 10,
      number: 2,
      name: "Chart",
      type: "embedded_html",
      body: "<p>x</p>",
      html_url: "https://github.com/a/b/pull/3/artifacts/2",
    },
  ]);
  assert.deepEqual(await artifacts("t0k", "a", "b", 3), [
    { number: 1, name: "Plan", html: false, body: "# Plan", url: "https://github.com/a/b/pull/3/artifacts/1" },
    { number: 2, name: "Chart", html: true, body: "<p>x</p>", url: "https://github.com/a/b/pull/3/artifacts/2" },
  ]);
  assert.equal(asked[0].url, "https://api.github.com/repos/a/b/pulls/3/artifacts?per_page=100");
  assert.equal(asked[0].auth, "Bearer t0k");
});

test("no artifacts where GitHub has none, and an error otherwise", async () => {
  answer(404, { message: "Not Found" });
  assert.deepEqual(await artifacts("t0k", "a", "b", 3), []);
  answer(500, { message: "Server Error" });
  await assert.rejects(artifacts("t0k", "a", "b", 3), /GitHub answered 500/);
});

test("an HTML artifact loads nothing from elsewhere and shows light", () => {
  const page = sandboxed('<img src="https://tracker.test/x.png">');
  assert.match(
    page,
    /^<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; style-src 'unsafe-inline'; img-src data:">/,
  );
  assert.match(page, /<meta name="color-scheme" content="light">/);
  assert.ok(page.endsWith('<img src="https://tracker.test/x.png">'));
});

test("an HTML artifact cannot send its frame to another host with meta or link tags, while SVG metadata stays intact", () => {
  const page = sandboxed(
    '<META HTTP-EQUIV="refresh" content="0;url=https://tracker.test/"><meta/http-equiv=refresh content="0;url=https://tracker.test/"><link rel="preconnect" href="https://tracker.test"><svg><metadata>ok</metadata></svg>',
  );
  // Only the two meta tags of the sandbox itself are left, no <link> tags remain, and <metadata> is untouched.
  assert.equal(page.match(/<meta(?=[\s/>]|$)/gi)?.length, 2);
  assert.equal(page.match(/<link(?=[\s/>]|$)/gi), null);
  assert.ok(page.includes("<svg><metadata>ok</metadata></svg>"));
});
