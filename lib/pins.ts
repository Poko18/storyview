import { db } from "./db.ts";

// A commit of one repository pinned in a file of another, such as a Dockerfile that builds an image from it.
type Pin = {
  id: number;
  name: string;
  // "owner/name" whose commits are pinned.
  source: string;
  // The source branch that pins move along. Empty for its default branch.
  branch: string;
  // "owner/name" that holds the pin, and the file it is in.
  deploy: string;
  file: string;
  // A regex whose first group is the SHA. Empty for the first full SHA after "<source name>.git".
  pattern?: string;
  // Title markers: open pull requests of `deploy` with `staging` are staging images, with `release` the release.
  staging?: number;
  release?: number;
};

const REPOSITORY = /^[\w.-]+\/[\w.-]+$/;

const marker = (value: unknown) => {
  if (value === undefined || value === null || value === "") return undefined;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Pick the staging and release markers from your title markers.");
  return id;
};

// A pin comes from a form, so every field is checked before it is stored.
function cleanPin(input: Partial<Pin>): Omit<Pin, "id"> {
  const pin = {
    name: String(input.name ?? "").trim(),
    source: String(input.source ?? "").trim(),
    branch: String(input.branch ?? "").trim(),
    deploy: String(input.deploy ?? "").trim(),
    file: String(input.file ?? "").trim(),
    pattern: String(input.pattern ?? "").trim() || undefined,
    staging: marker(input.staging),
    release: marker(input.release),
  };
  if (!pin.name || pin.name.length > 100) throw new Error("Give the pin a name of up to 100 characters.");
  if (!REPOSITORY.test(pin.source) || !REPOSITORY.test(pin.deploy))
    throw new Error("Pick the source and the deploy repository as owner/name.");
  if (!pin.file || pin.file.startsWith("/")) throw new Error("Give the file's path inside the deploy repository.");
  if (pin.pattern) {
    let groups = 0;
    try {
      // An empty alternative matches anything, so the match shows how many groups the pattern has.
      groups = new RegExp(`${pin.pattern}|`).exec("")!.length - 1;
    } catch {
      throw new Error("The pattern does not compile.");
    }
    if (!groups) throw new Error("Put the SHA in a group, for example hard ([0-9a-f]{40}).");
  }
  return pin;
}

const pins = () =>
  (db().prepare("SELECT id, pin FROM pins ORDER BY id").all() as { id: number; pin: string }[]).map(
    (row): Pin => ({ branch: "", ...JSON.parse(row.pin), id: row.id }),
  );

function savePin(input: Partial<Pin>) {
  const pin = JSON.stringify(cleanPin(input));
  if (input.id === undefined) db().prepare("INSERT INTO pins (pin) VALUES (?)").run(pin);
  else db().prepare("UPDATE pins SET pin = ? WHERE id = ?").run(pin, Number(input.id));
}

const removePin = (id: number) => void db().prepare("DELETE FROM pins WHERE id = ?").run(Number(id));

// The pinned SHA in a file's text, and its line counted from 1.
function pinnedSha(text: string, pin: Pick<Pin, "source" | "pattern">) {
  let at: number;
  let sha: string | undefined;
  if (pin.pattern) {
    const found = new RegExp(pin.pattern, "m").exec(text);
    sha = found?.[1];
    at = found && sha ? found.index + found[0].indexOf(sha) : -1;
  } else {
    // "/name.git" and not "/name-other.git": a file can clone several repositories. The search ends at the next
    // clone, so a clone without a pin does not take the next clone's SHA.
    const clone = `/${pin.source.split("/")[1].toLowerCase()}.git`;
    const after = text.toLowerCase().indexOf(clone);
    const rest = after < 0 ? "" : text.slice(after + clone.length);
    // ".git" that ends a repository's address, not the one in "github.com".
    const next = rest.search(/\.git\b/);
    const found = after < 0 ? null : /\b[0-9a-f]{40}\b/.exec(rest.slice(0, next < 0 ? undefined : next));
    sha = found?.[0];
    at = found ? after + clone.length + found.index : -1;
  }
  return sha && at >= 0 ? { sha, line: text.slice(0, at).split("\n").length } : undefined;
}

export { cleanPin, pinnedSha, pins, removePin, savePin };
export type { Pin };
