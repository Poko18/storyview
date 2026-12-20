import type { PullRequest, View } from "./github.ts";

// Grouping the reviews table by a regex from Settings. Nothing here reads the database: the table imports it.

function cleanGroupPattern(input: unknown) {
  const pattern = String(input ?? "").trim();
  if (pattern.length > 200) throw new Error("Give a regex of up to 200 characters.");
  try {
    new RegExp(pattern);
  } catch {
    throw new Error("The regex does not compile.");
  }
  return pattern;
}

// A stored regex that no longer compiles groups nothing, so the page still loads.
// ponytail: a regex that backtracks badly blocks the server on each load, as marker and tracker regexes can; match
// in a worker with a time limit if patterns ever come from people other than the app's own user.
function groupRegex(pattern: string) {
  if (!pattern) return undefined;
  try {
    return new RegExp(pattern, "g");
  } catch {
    return undefined;
  }
}

// The first match that is not empty, in the title, else in the branch.
function keyIn(regex: RegExp, title: string, branch = "") {
  const first = (text: string) => [...text.matchAll(regex)].find((match) => match[0])?.[0];
  return first(title) ?? first(branch);
}

function groupKey(pattern: string, title: string, branch = "") {
  const regex = groupRegex(pattern);
  return regex && keyIn(regex, title, branch);
}

function withGroups(views: View[], pattern: string): View[] {
  const regex = groupRegex(pattern);
  if (!regex) return views;
  return views.map((view) => ({
    ...view,
    rows: view.rows.map((row) => {
      const group = keyIn(regex, row.title, row.branch);
      return group ? { ...row, group } : row;
    }),
  }));
}

// Groups in the order of their first row, so they follow the table's sort. Rows without a key come last.
function groupRows(rows: PullRequest[]) {
  const groups = new Map<string | undefined, PullRequest[]>();
  for (const row of rows.filter((row) => row.group)) groups.set(row.group, [...(groups.get(row.group) ?? []), row]);
  const rest = rows.filter((row) => !row.group);
  return [
    ...[...groups].map(([key, rows]) => ({ key, rows })),
    ...(rest.length ? [{ key: undefined, rows: rest }] : []),
  ];
}

export { cleanGroupPattern, groupKey, groupRegex, groupRows, withGroups };
