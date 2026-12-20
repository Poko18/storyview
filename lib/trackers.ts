import { db } from "./db.ts";
import { covers } from "./match.ts";

// A Jira site the app reads tickets from, for the pull requests of some repositories.
type Tracker = {
  id: number;
  name: string;
  // https://<name>.atlassian.net
  site: string;
  email: string;
  // A Jira API token. It stays on the server: never in a page, a log or an error.
  token: string;
  // A regex for a ticket key in a pull request's title or branch.
  key: string;
  // Each "owner/name" or "owner/*". Empty for every repository.
  repositories: string[];
  // The Jira Software board whose active sprint is "the current sprint".
  board?: number;
  sprintField: string;
};
type PublicTracker = Omit<Tracker, "token"> & { tokenSet: boolean };

const names = (value: unknown) => [...new Set((Array.isArray(value) ? value : []).map((item) => String(item).trim()))];
const FIELD = /^customfield_\d+$/;

// A tracker comes from a form, so every field is checked before it is stored. An empty token keeps the stored one.
function cleanTracker(input: Partial<Tracker>, stored?: Tracker): Omit<Tracker, "id"> {
  const board = input.board === undefined || input.board === null || String(input.board) === "" ? undefined : Number(input.board);
  const site = String(input.site ?? "").trim().replace(/\/+$/, "");
  const tracker = {
    name: String(input.name ?? "").trim(),
    site,
    email: String(input.email ?? "").trim(),
    token: String(input.token ?? "").trim() || (stored?.site === site ? stored.token : ""),
    key: String(input.key ?? "").trim() || "[A-Z][A-Z0-9]+-\\d+",
    repositories: names(input.repositories),
    ...(board === undefined ? {} : { board }),
    sprintField: String(input.sprintField ?? "").trim() || "customfield_10020",
  };
  if (!tracker.name || tracker.name.length > 100) throw new Error("Give the tracker a name of up to 100 characters.");
  if (!/^https:\/\/[\w.-]+(:\d+)?$/.test(tracker.site)) throw new Error("Give the site as https://<name>.atlassian.net.");
  if (!/^[^@\s]+@[^@\s]+$/.test(tracker.email)) throw new Error("Give the email address you sign in to Jira with.");
  if (!tracker.token) throw new Error("Give a Jira API token. A saved one is kept only for the same site.");
  try {
    new RegExp(tracker.key);
  } catch {
    throw new Error("The ticket key regex does not compile.");
  }
  if (!tracker.repositories.every((name) => /^[\w.-]+\/([\w.-]+|\*)$/.test(name)))
    throw new Error("Pick each repository as owner/name or owner/*, or none for every repository.");
  if (board !== undefined && !(Number.isInteger(board) && board > 0)) throw new Error("The board is a positive number.");
  if (!FIELD.test(tracker.sprintField)) throw new Error("Give the sprint field as customfield_<number>.");
  return tracker;
}

const trackers = () =>
  (db().prepare("SELECT id, tracker FROM trackers ORDER BY id").all() as { id: number; tracker: string }[]).map(
    (row): Tracker => ({ repositories: [], ...JSON.parse(row.tracker), id: row.id }),
  );

const publicTrackers = (): PublicTracker[] =>
  trackers().map(({ token, ...tracker }) => ({ ...tracker, tokenSet: Boolean(token) }));

function saveTracker(input: Partial<Tracker>) {
  const stored = input.id === undefined ? undefined : trackers().find((tracker) => tracker.id === Number(input.id));
  const tracker = JSON.stringify(cleanTracker(input, stored));
  if (input.id === undefined) db().prepare("INSERT INTO trackers (tracker) VALUES (?)").run(tracker);
  else db().prepare("UPDATE trackers SET tracker = ? WHERE id = ?").run(tracker, Number(input.id));
}

const removeTracker = (id: number) => void db().prepare("DELETE FROM trackers WHERE id = ?").run(Number(id));

// The first tracker for a repository, "owner/name".
const trackerFor = (repository: string) => trackers().find((tracker) => covers(tracker.repositories, repository));

// The first tracker with a board for an owner's activity, or for any owner.
const trackerForOwner = (owner?: string) =>
  trackers().find(
    (tracker) =>
      tracker.board &&
      (!owner ||
        !tracker.repositories.length ||
        tracker.repositories.some((name) => name.toLowerCase().startsWith(`${owner.toLowerCase()}/`))),
  );

export { cleanTracker, publicTrackers, removeTracker, saveTracker, trackerFor, trackerForOwner, trackers };
export type { PublicTracker, Tracker };
