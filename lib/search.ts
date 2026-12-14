// GitHub refuses a search query longer than this, and counts the `user:` qualifiers in.
const QUERY_MAX = 256;

// The owners as `user:` qualifiers, in as few groups as still fit next to `fixed` in one search query.
function scopes(owners: string[], fixed: string) {
  const groups: string[] = [];
  for (const owner of owners) {
    const last = groups.at(-1);
    const joined = `${last} user:${owner}`;
    if (last && `${fixed} ${joined}`.length <= QUERY_MAX) groups[groups.length - 1] = joined;
    else groups.push(`user:${owner}`);
  }
  return groups;
}

// Paging a search sorted by last update gives a pull request twice when it is updated between two pages.
const unique = <T extends { id: string }>(items: T[]) => [...new Map(items.map((item) => [item.id, item])).values()];

// What a later try may not meet again: GitHub's gateway giving up on a heavy page, a timeout, a dropped
// connection. Not a secondary rate limit: asking again within minutes can make GitHub hold it longer, so
// lib/kept.ts waits ten before the next fetch.
const TRANSIENT = /bad gateway|service unavailable|gateway time-?out|timeout|timed out|fetch failed/i;
const transient = (error: unknown) =>
  error instanceof Error && ([502, 503, 504].includes(error.cause as number) || TRANSIENT.test(error.message));

// ponytail: two more tries a second or two apart. A longer outage still fails then, and the page says so rather
// than show part of the range as all of it.
async function retried<T>(ask: () => Promise<T>, pause = 1000): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ask();
    } catch (error) {
      if (attempt === 3 || !transient(error)) throw error;
      await new Promise((done) => setTimeout(done, pause * attempt));
    }
  }
}

export { QUERY_MAX, retried, scopes, unique };
