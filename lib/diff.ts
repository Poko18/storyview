// `at` is the line of the new file a row sits at. A removed row has no line there, so it takes the next one.
// `more` marks a line that is not in the diff: shown from the file itself, around a hunk.
type Line = {
  text: string;
  kind: "hunk" | "added" | "removed" | "same";
  before?: number;
  after?: number;
  at?: number;
  more?: boolean;
  // A line something points at, such as a step of a finding.
  mark?: boolean;
};

function parse(patch: string) {
  let before = 0;
  let after = 0;

  return patch.split("\n").map<Line>((text) => {
    const hunk = text.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
    if (hunk) {
      before = Number(hunk[1]);
      after = Number(hunk[2]);
      return { text, kind: "hunk" };
    }
    if (text.startsWith("+")) return { text, kind: "added", at: after, after: after++ };
    if (text.startsWith("-")) return { text, kind: "removed", at: after, before: before++ };
    // "\ No newline at end of file" belongs to the line above and has no number of its own.
    if (text.startsWith("\\")) return { text, kind: "hunk" };
    return { text, kind: "same", at: after, before: before++, after: after++ };
  });
}

// The lines of the new file that the diff leaves out above the hunk header at `index`, or after the last
// row when `index` is the length. `shift` is how far the old file's numbers are behind there.
function room(lines: Line[], index: number) {
  let before = 1;
  let after = 1;
  for (const line of lines.slice(0, index)) {
    const hunk = line.text.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
    if (line.kind === "hunk" && hunk) [before, after] = [Number(hunk[1]), Number(hunk[2])];
    if (line.kind === "same" || line.kind === "removed") before++;
    if (line.kind === "same" || line.kind === "added") after++;
  }
  const hunk = lines[index]?.text.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
  return hunk
    ? { from: after, to: Number(hunk[2]) - 1, shift: Number(hunk[2]) - Number(hunk[1]) }
    : { from: after, to: Infinity, shift: after - before };
}

// Shows up to `count` more lines of `file` (the new file, line by line) in that gap: "up" grows the hunk
// below the header, "down" the one above it. A gap that closes loses its header.
function widen(lines: Line[], file: string[], index: number, way: "up" | "down", count = 20) {
  const { from, to, shift } = room(lines, index);
  const last = Math.min(to, file.length);
  const [start, end] =
    way === "up" ? [Math.max(from, last - count + 1), last] : [from, Math.min(last, from + count - 1)];
  const added = file.slice(start - 1, end).map((text, offset): Line => ({
    text: " " + text,
    kind: "same",
    before: start + offset - shift,
    after: start + offset,
    at: start + offset,
    more: true,
  }));
  const closed = start <= from && end >= last;
  const header: Line[] =
    index >= lines.length || closed
      ? []
      : [{ kind: "hunk", text: `@@ -${(way === "up" ? start : to + 1) - shift} +${way === "up" ? start : to + 1} @@` }];
  return [
    ...lines.slice(0, index),
    ...(way === "up" ? [...header, ...added] : [...added, ...header]),
    ...lines.slice(index + 1),
  ];
}

// Lines `from` to `to` of the new file (`file`, line by line), with the diff's own lines where it has them, so a
// change next to an unchanged line keeps its colour. Deleted lines sit above the line that follows them.
function span(diff: Line[], file: string[], from: number, to: number) {
  const lines: Line[] = [];
  for (let at = Math.max(1, from); at <= Math.min(to, file.length); at++) {
    const own = diff.filter((line) => line.kind !== "hunk" && line.at === at);
    lines.push(...own);
    if (own.every((line) => line.kind === "removed")) {
      // Above the first hunk the files are as far apart as where it starts.
      let shift: number | undefined;
      for (const line of diff) {
        const hunk = line.text.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
        if (line.kind === "hunk" && hunk && (shift === undefined || Number(hunk[2]) <= at))
          shift = Number(hunk[2]) - Number(hunk[1]);
        shift ??= 0;
        if (line.kind === "added" && line.at! < at) shift++;
        if (line.kind === "removed" && line.at! <= at) shift--;
      }
      lines.push({ text: " " + file[at - 1], kind: "same", before: at - (shift ?? 0), after: at, at, more: true });
    }
  }
  // Lines deleted at the end of the file have no line after them to sit above.
  if (to >= file.length) lines.push(...diff.filter((line) => line.kind === "removed" && line.at! > file.length));
  return lines;
}

export { parse, room, span, widen };
export type { Line };
