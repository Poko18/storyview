// A Markdown or HTML document attached to a pull request, as `gh pr-artifact publish` makes it.
type Artifact = { number: number; name: string; html: boolean; body: string; url: string };

// Each artifact's version for the pull request's head commit, or its newest one without a commit.
// ponytail: the first 100 artifacts; follow the Link header if a pull request ever has more.
async function artifacts(token: string, owner: string, repository: string, number: number): Promise<Artifact[]> {
  const response = await fetch(
    `https://api.github.com/repos/${owner}/${repository}/pulls/${number}/artifacts?per_page=100`,
    { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" }, cache: "no-store" },
  );
  // Pull request artifacts are a GitHub preview: where they are not on, GitHub answers 404.
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for the artifacts.`);
  const items = (await response.json()) as {
    number: number;
    name: string;
    type: string;
    body?: string;
    html_url: string;
  }[];
  return items.map((item) => ({
    number: item.number,
    name: item.name,
    html: item.type === "embedded_html",
    body: item.body ?? "",
    url: item.html_url,
  }));
}

// An HTML artifact is anyone's page. In a sandbox it runs no script, and this policy keeps it from loading
// anything from elsewhere, which would tell that host who looks at it. It shows light, as on GitHub.
// The policy does not stop `<meta http-equiv="refresh">` or `<link rel="dns-prefetch|preconnect">` from reaching
// another host, so the page's own `<meta>` and `<link>` tags are renamed at tag-name boundaries (leaving SVG `<metadata>`
// intact). Leading `<!DOCTYPE html>` keeps standards-mode artifacts out of quirks mode.
const sandboxed = (body: string) =>
  `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; style-src 'unsafe-inline'; img-src data:"><meta name="color-scheme" content="light">${body.replace(/<(meta|link)(?=[\s/>]|$)/gi, "<x-$1")}`;

export { artifacts, sandboxed };
export type { Artifact };
