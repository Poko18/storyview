import "server-only";
import { execFile } from "node:child_process";
import type { Target } from "@/lib/agents";
import { db } from "@/lib/db";
import { notifying } from "@/lib/rules";

type Notice = { id: number; pull: string; title: string; text: string; at: string };

// A notification of the system, so it arrives with no page of the app open.
function desktop(title: string, text: string) {
  const done = () => {};
  if (process.platform === "darwin")
    execFile(
      "osascript",
      // The texts go in as arguments, never into the script: a title is somebody else's words.
      [
        "-e",
        "on run argv",
        "-e",
        "display notification (item 1 of argv) with title (item 2 of argv) subtitle (item 3 of argv)",
        "-e",
        "end run",
        title,
        "Storyview",
        text,
      ],
      done,
    );
  else if (process.platform === "linux") execFile("notify-send", ["--", `Storyview: ${text}`, title], done);
}

// Tells you about a pull request where the rules that match it ask. A request for your review is in the
// bell anyway, so `bell: false` leaves it out of the notices there.
function tell(pull: Target, author: string, title: string, text: string, bell = true) {
  // Scans and repairs run under a stand-in owner "-", and are no pull request.
  if (pull.owner === "-") return;
  // A notice is never worth a failed review: a busy database leaves it out.
  try {
    const where = notifying(pull, author);
    if (where.includes("mac")) desktop(title, text);
    if (!where.includes("app") || !bell) return;
    const name = `${pull.owner}/${pull.repository}#${pull.number}`;
    const now = new Date();
    // The newest notice of a pull request stands for it, and a week-old one is old news.
    db()
      .prepare("DELETE FROM notices WHERE pull = ? OR at < ?")
      .run(name, new Date(now.getTime() - 7 * 86_400_000).toISOString());
    db()
      .prepare("INSERT INTO notices (pull, title, text, at) VALUES (?, ?, ?, ?)")
      .run(name, title, text, now.toISOString());
  } catch {}
}

const notices = () =>
  db()
    .prepare("SELECT id, pull, title, text, at FROM notices ORDER BY id DESC LIMIT 50")
    .all()
    .map((row) => ({ ...row }) as Notice);

const dropNotice = (id: number) => void db().prepare("DELETE FROM notices WHERE id = ?").run(Number(id));

export { dropNotice, notices, tell };
