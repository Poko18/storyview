# Set up Storyview

You are a coding agent, and the person you work for asked you to set up Storyview on this machine. Storyview is a
code review app that runs locally: an agent reads a pull request in a worktree of a local clone and writes a guided
review, and the person reads it, keeps the comments they agree with and sends one review to GitHub.

Do the steps in order. Tell the person what you are about to do before each step that installs or changes anything,
and stop to ask when a step says so. Do not work around a missing sign-in: ask the person to do it.

## 1. Check what is needed

Run these and report what is missing:

```bash
node --version      # 22.18 or newer
git --version
gh auth status      # the GitHub CLI, signed in
```

- Node.js older than 22.18 or missing: ask the person to install a current Node.js, then go on. The install
  refuses older versions.
- `gh` missing: ask them to install the GitHub CLI from https://cli.github.com.
- `gh` not signed in: ask them to run `gh auth login` themselves. Do not run it for them.

For agent reviews inside the app, Storyview uses any signed-in coding CLI you already have: Claude Code (`claude`), Antigravity (`agy`), or Codex (`codex`). If none is installed, say so: the app still works for reading pull requests, and the review skill works from your own session.

## 2. Get the code

Ask where to put it. The default is `~/storyview`.

```bash
git clone https://github.com/Poko18/storyview ~/storyview
cd ~/storyview
npm install
```

## 3. Install the skill

This links the `storyview` skill into Claude Code (`~/.claude/skills`) and Codex (`~/.agents/skills`), so any session
can review a pull request into the app with "review owner/repo#123 with storyview".

```bash
npm run skill
```

## 4. Start the app

By default, run the browser version:

```bash
npm run app
```

It builds the app once, which takes about 30 seconds, and then every page opens instantly. Run it in the background
or in a terminal the person keeps open, and wait for the line that starts with `Local:`. Open the address on that line
for them rather than assuming `http://127.0.0.1:3000`. If it stops because port 3000 is already in use, start it on
another port with `PORT=3001 npm run app`. The app listens on `127.0.0.1` only and uses the GitHub CLI's sign-in, so
there is nothing else to sign in to.

After each `git pull`, stop it and run `npm run app` again so it builds the new version.

On macOS, ask whether they want the browser version (default) or the Mac app (`Storyview.app` in `~/Applications`).
If they want the Mac app:

```bash
npm run mac
open ~/Applications/Storyview.app
```

It gives Storyview a Dock icon and its own window, starts the local server automatically when port 3000 is free, stops
it on quit, and posts macOS notifications that open the pull request in the window. If port 3000 is already used by
another app, use the browser version on another port instead. Run `npm run mac` again after a change to `macos/`.

## 5. Tell them what is next

In three or four lines:

- The Reviews page lists the pull requests that wait for them. **Review with agent** on any of them starts a review.
- From any agent session: "review owner/repo#123 with storyview" writes the review into the app and answers with its link.
- The Activity page shows what happened on the pull requests of their organizations, and who hands reviews to whom.
- Nothing is sent to GitHub until they press Submit on a review.
