const events = { approve: "APPROVE", request_changes: "REQUEST_CHANGES", comment: "COMMENT" } as const;

type Outgoing = {
  event: (typeof events)[keyof typeof events];
  body: string;
  comments: { path: string; line: number; side: "LEFT" | "RIGHT"; body: string }[];
};

// What the page sends when you press Submit, checked and in the shape GitHub takes. The input comes
// from a browser, so nothing about it is trusted.
function outgoing(review: { verdict?: unknown; body?: unknown; comments?: unknown }): Outgoing {
  const verdict = String(review.verdict);
  if (!Object.hasOwn(events, verdict)) throw new Error("Pick a verdict.");
  const event = events[verdict as keyof typeof events];
  const body = String(review.body ?? "").trim();
  const sent = Array.isArray(review.comments) ? (review.comments as Record<string, unknown>[]) : [];
  if (sent.length > 200) throw new Error("Too many comments for one review.");
  const comments = sent.map((comment) => ({
    path: String(comment?.path ?? ""),
    line: Number(comment?.line),
    side: comment?.side === "LEFT" ? ("LEFT" as const) : ("RIGHT" as const),
    body: String(comment?.body ?? "").trim(),
  }));
  if (
    comments.some((comment) => !comment.path || !comment.body || !Number.isInteger(comment.line) || comment.line < 1)
  ) {
    throw new Error("A comment is empty or has no line.");
  }
  if (event !== "APPROVE" && !body && comments.length === 0) throw new Error("Write a summary or keep a comment.");
  return { event, body, comments };
}

export { outgoing };
