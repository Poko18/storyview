// `at` is the line of the new file a row sits at. A removed row has no line there, so it takes the next one.
type Line = { text: string; kind: "hunk" | "added" | "removed" | "same"; before?: number; after?: number; at?: number };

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

export { parse };
export type { Line };
