import { db } from "./db.ts";
import type { View } from "./github.ts";
import { covers, titleMatches, type TitleMatch } from "./match.ts";

// A label for pull requests whose title matches, such as "staging image" for "DONT MERGE".
type Marker = TitleMatch & {
  id: number;
  name: string;
  // Each "owner/name" or "owner/*". Empty for every repository.
  repositories: string[];
  label: string;
  // Keep matching pull requests out of "Needs review" and the sidebar's count.
  keepOut: boolean;
};

const kinds = ["starts", "contains", "regex"] as const;
const names = (value: unknown) => [...new Set((Array.isArray(value) ? value : []).map((item) => String(item).trim()))];

// A marker comes from a form, so every field is checked before it is stored.
function cleanMarker(input: Partial<Marker>): Omit<Marker, "id"> {
  const marker = {
    name: String(input.name ?? "").trim(),
    repositories: names(input.repositories),
    match: input.match as Marker["match"],
    pattern: String(input.pattern ?? "").trim(),
    label: String(input.label ?? "").trim(),
    keepOut: input.keepOut === true,
  };
  if (!marker.name || marker.name.length > 100) throw new Error("Give the marker a name of up to 100 characters.");
  if (!marker.repositories.every((name) => /^[\w.-]+\/([\w.-]+|\*)$/.test(name)))
    throw new Error("Pick each repository as owner/name or owner/*, or none for every repository.");
  if (!kinds.includes(marker.match)) throw new Error("Pick how the title should match.");
  if (!marker.pattern || marker.pattern.length > 200) throw new Error("Give a pattern of up to 200 characters.");
  if (marker.match === "regex")
    try {
      new RegExp(marker.pattern, "i");
    } catch {
      throw new Error("The regex does not compile.");
    }
  if (!marker.label || marker.label.length > 40) throw new Error("Give a label of up to 40 characters.");
  return marker;
}

const markers = () =>
  (db().prepare("SELECT id, marker FROM markers ORDER BY id").all() as { id: number; marker: string }[]).map(
    (row): Marker => ({ repositories: [], keepOut: false, ...JSON.parse(row.marker), id: row.id }),
  );

function saveMarker(input: Partial<Marker>) {
  const marker = JSON.stringify(cleanMarker(input));
  if (input.id === undefined) db().prepare("INSERT INTO markers (marker) VALUES (?)").run(marker);
  else db().prepare("UPDATE markers SET marker = ? WHERE id = ?").run(marker, Number(input.id));
}

const removeMarker = (id: number) => void db().prepare("DELETE FROM markers WHERE id = ?").run(Number(id));

// The markers of a pull request, by its title and "owner/name".
const marking = (title: string, repository: string, list = markers()) =>
  list.filter((marker) => covers(marker.repositories, repository) && titleMatches(marker, title));

function withMarkers(views: View[]): View[] {
  const list = markers();
  return views.map((view) => ({
    ...view,
    rows: view.rows.map((row) => {
      const found = marking(row.title, row.repository, list);
      const kept = row.shown !== "hidden" && found.some((marker) => marker.keepOut);
      return { ...row, labels: [...new Set(found.map((marker) => marker.label))], ...(kept ? { shown: "kept" as const } : {}) };
    }),
  }));
}

export { cleanMarker, marking, markers, removeMarker, saveMarker, withMarkers };
export type { Marker };
