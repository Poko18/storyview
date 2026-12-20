// Matching that the server and the browser both do. Nothing here reads the database.

// An empty list covers every repository. Each entry is "owner/name" or "owner/*".
function covers(repositories: string[], repository: string) {
  const name = repository.toLowerCase();
  const inside = (pattern: string) =>
    pattern.endsWith("/*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern;
  return !repositories.length || repositories.some((pattern) => inside(pattern.toLowerCase()));
}

type TitleMatch = { match: "starts" | "contains" | "regex"; pattern: string };

// Without case. "Starts with" looks past a conventional-commit prefix such as "build(ACME-1): ".
function titleMatches({ match, pattern }: TitleMatch, title: string) {
  if (match === "regex") return new RegExp(pattern, "i").test(title);
  const text = title.toLowerCase();
  const wanted = pattern.toLowerCase();
  return match === "starts" ? text.replace(/^\w+(\([^)]*\))?!?:\s*/, "").startsWith(wanted) : text.includes(wanted);
}

export { covers, titleMatches };
export type { TitleMatch };
