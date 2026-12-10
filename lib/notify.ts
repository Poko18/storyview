import "server-only";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { Target } from "@/lib/agents";
import { db } from "@/lib/db";
import { notifying } from "@/lib/rules";

type Notice = { id: number; pull: string; title: string; text: string; at: string };

const run = promisify(execFile);

// macOS shows a notification under the app that posts it, with that app's name and icon; through osascript
// that is Script Editor. So a small app of Storyview's own posts them: built once, with the Storyview icon.
// An applet takes no arguments, so each notification reaches it as a file to open, which it then deletes.
const NOTIFIER = path.join(homedir(), ".storyview", "Storyview.app");
const APPLET = [
  "on open theFiles",
  "repeat with theFile in theFiles",
  "set thePath to POSIX path of theFile",
  "set theLines to paragraphs of (read (POSIX file thePath) as «class utf8»)",
  'display notification (item 1 of theLines) with title "Storyview" subtitle (item 2 of theLines)',
  'do shell script "rm -f " & quoted form of thePath',
  "end repeat",
  "end open",
];

let built: Promise<boolean> | undefined;
const notifier = () =>
  (built ??= (async () => {
    if (existsSync(NOTIFIER)) return true;
    const work = await mkdtemp(path.join(path.dirname(NOTIFIER), "building-"));
    const env = { ...process.env, TMPDIR: work };
    try {
      const app = path.join(work, "Storyview.app");
      await run("osacompile", ["-o", app, ...APPLET.flatMap((line) => ["-e", line])]);
      // The app's own icon, drawn large enough to look sharp. Without it the applet's stands in.
      await (async () => {
        const svg = await readFile(path.join(process.cwd(), "app", "icon.svg"), "utf8");
        await writeFile(path.join(work, "icon.svg"), svg.replace("<svg ", '<svg width="1024" height="1024" '));
        await run("sips", ["-s", "format", "png", path.join(work, "icon.svg"), "--out", path.join(work, "icon.png")], {
          env,
        });
        const set = path.join(work, "icon.iconset");
        await mkdir(set);
        for (const size of [16, 32, 128, 256, 512])
          for (const [scale, name] of [
            [1, `icon_${size}x${size}.png`],
            [2, `icon_${size}x${size}@2x.png`],
          ] as const)
            await run(
              "sips",
              [
                "-z",
                String(size * scale),
                String(size * scale),
                path.join(work, "icon.png"),
                "--out",
                path.join(set, name),
              ],
              { env },
            );
        await run("iconutil", ["-c", "icns", set, "-o", path.join(app, "Contents", "Resources", "applet.icns")]);
      })().catch(() => {});
      const info = path.join(app, "Contents", "Info.plist");
      await run("plutil", ["-replace", "CFBundleIdentifier", "-string", "io.storyview.notifications", info]);
      // No icon in the Dock while it posts.
      await run("plutil", ["-replace", "LSUIElement", "-bool", "true", info]);
      await run("codesign", ["--force", "--sign", "-", app]);
      await rename(app, NOTIFIER);
      return true;
    } catch {
      built = undefined;
      return false;
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  })());

// A notification of the system, so it arrives with no page of the app open. The texts never go into a
// script: a title is somebody else's words.
function desktop(title: string, text: string) {
  const line = (value: string) => value.replace(/[\r\n]+/g, " ");
  if (process.platform === "linux") return void run("notify-send", ["--", `Storyview: ${text}`, title]).catch(() => {});
  if (process.platform !== "darwin") return;
  void notifier()
    .then(async (ok) => {
      if (!ok) throw new Error("no notifier");
      const note = path.join(path.dirname(NOTIFIER), `notice-${randomUUID()}.txt`);
      await writeFile(note, `${line(title)}\n${line(text)}\n`);
      await run("open", ["-g", "-a", NOTIFIER, note]);
    })
    .catch(() =>
      run("osascript", [
        "-e",
        "on run argv",
        "-e",
        'display notification (item 1 of argv) with title "Storyview" subtitle (item 2 of argv)',
        "-e",
        "end run",
        title,
        text,
      ]).catch(() => {}),
    );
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
