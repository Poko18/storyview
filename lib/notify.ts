import "server-only";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { pullName, type Target } from "@/lib/agents";
import { db } from "@/lib/db";
import { notifying, type Channel } from "@/lib/rules";

type Notice = { id: number; pull: string; title: string; text: string; at: string };

const run = promisify(execFile);

// macOS shows a notification under the app that posts it, with that app's name and icon; through osascript
// that is Script Editor. So a small app of Storyview's own posts them: built once, with the Storyview icon.
// An applet takes no arguments, so each notification reaches it as a file to open, which it then deletes.
const NOTIFIER = path.join(homedir(), ".storyview", "Storyview.app");
// An app built before it carried this icon is built again.
const ICON = path.join(NOTIFIER, "Contents", "Resources", "storyview.icns");
const APPLET = [
  "on open theFiles",
  "repeat with theFile in theFiles",
  "set thePath to POSIX path of theFile",
  "set theLines to paragraphs of (read (POSIX file thePath) as «class utf8»)",
  'display notification (item 1 of theLines) with title "Storyview" subtitle (item 2 of theLines) sound name "Glass"',
  'do shell script "rm -f " & quoted form of thePath',
  "end repeat",
  "end open",
];

let built: Promise<boolean> | undefined;
const notifier = () =>
  (built ??= (async () => {
    if (existsSync(ICON)) return true;
    const work = await mkdtemp(path.join(path.dirname(NOTIFIER), "building-"));
    const env = { ...process.env, TMPDIR: work };
    try {
      const app = path.join(work, "Storyview.app");
      const info = path.join(app, "Contents", "Info.plist");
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
        // An applet with `on open` is a droplet: its Info.plist names droplet.icns and the droplet in Assets.car,
        // which macOS prefers. So the icon gets its own name, and the asset catalog goes.
        const resources = path.join(app, "Contents", "Resources");
        await run("iconutil", ["-c", "icns", set, "-o", path.join(resources, "storyview.icns")]);
        await rm(path.join(resources, "Assets.car"), { force: true });
        await run("plutil", ["-replace", "CFBundleIconFile", "-string", "storyview", info]);
        await run("plutil", ["-remove", "CFBundleIconName", info]).catch(() => {});
      })().catch(() => {});
      await run("plutil", ["-replace", "CFBundleIdentifier", "-string", "io.storyview.notifications", info]);
      // No icon in the Dock while it posts.
      await run("plutil", ["-replace", "LSUIElement", "-bool", "true", info]);
      await run("codesign", ["--force", "--sign", "-", app]);
      await rm(NOTIFIER, { recursive: true, force: true });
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
// script: a title is somebody else's words. While the Mac app of `npm run mac` runs, it posts the notification
// itself, and a click opens `page` in its window: AppleScript's notifications open Script Editor on a click.
function desktop(title: string, text: string, page: string) {
  const line = (value: string) => value.replace(/[\r\n]+/g, " ");
  if (process.platform === "linux") return void run("notify-send", ["--", `Storyview: ${text}`, title]).catch(() => {});
  if (process.platform !== "darwin") return;
  // The applet reads the first two lines, the Mac app all three.
  void (async () => {
    let note: string | undefined;
    try {
      await mkdir(path.dirname(NOTIFIER), { recursive: true });
      note = path.join(path.dirname(NOTIFIER), `notice-${randomUUID()}.txt`);
      await writeFile(note, `${line(title)}\n${line(text)}\n${page}\n`);
      const pgrepArgs = process.getuid ? ["-u", String(process.getuid()), "-x", "Storyview"] : ["-x", "Storyview"];
      if (await run("pgrep", pgrepArgs).then(() => true, () => false)) {
        if (await run("open", ["-g", "-b", "io.storyview.app", note]).then(() => true, () => false)) return;
      }
      if (!(await notifier())) throw new Error("no notifier");
      await run("open", ["-g", "-a", NOTIFIER, note]);
    } catch {
      if (note) await rm(note, { force: true }).catch(() => {});
      await run("osascript", [
        "-e",
        "on run argv",
        "-e",
        'display notification (item 1 of argv) with title "Storyview" subtitle (item 2 of argv) sound name "Glass"',
        "-e",
        "end run",
        // A title is anyone's, and one that starts with -e would be read as more script.
        "--",
        title,
        text,
      ]).catch(() => {});
    }
  })();
}

// Tells you about a pull request where the rules that match it ask. A request for your review is in the
// bell anyway, so `bell: false` leaves it out of the notices there. `where` goes past the rules, which are
// about pull requests others ask you to review.
function tell(pull: Target, author: string, title: string, text: string, bell = true, where?: Channel[]) {
  // Scans and repairs run under a stand-in owner "-", and are no pull request.
  if (pull.owner === "-") return;
  // A notice is never worth a failed review: a busy database leaves it out.
  try {
    const to = where ?? notifying(pull, author);
    const page = `/pulls/${[pull.owner, pull.repository, String(pull.number)].map(encodeURIComponent).join("/")}`;
    if (to.includes("mac")) desktop(title, text, page);
    if (!to.includes("app") || !bell) return;
    const name = pullName(pull);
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
