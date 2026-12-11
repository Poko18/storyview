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

- Node.js older than 22.18 or missing: ask the person to install a current Node.js, then go on.
- `gh` missing: ask them to install the GitHub CLI from https://cli.github.com.
- `gh` not signed in: ask them to run `gh auth login` themselves. Do not run it for them.

For agent reviews inside the app, Storyview also needs Claude Code installed and signed in (`claude --version`). If it
is missing, say so: the app still works for reading pull requests, and the review skill works from your own session.

## 2. Get the code

Ask where to put it. The default is `~/storyview`.

```bash
git clone https://github.com/Poko18/storyview ~/storyview
cd ~/storyview
npm install
```

## 3. Point it at the clones

The review agent works in a worktree of the person's own clone of a repository. Ask which folders hold their clones
(for example `~/code` or `~/Developer`). Storyview looks in `~/Repositories`, `~/Developer`, `~/code` and `~/src` on
its own, so this step is only needed for other folders. Setting it replaces that list, so name every folder, split
by `:`, in `.env.local`:

```bash
echo 'REVIEW_REPOS=~/code:~/work' >> .env.local
```

## 4. Install the skill

This links the `storyview` skill into Claude Code (`~/.claude/skills`) and Codex (`~/.agents/skills`), so any session
can review a pull request into the app with "review owner/repo#123 with storyview".

```bash
npm run skill
```

## 5. Start the app

```bash
npm run dev
```

Run it in the background or in a terminal the person keeps open, and wait for the line with `http://127.0.0.1:3000`.
Open that address for them. It listens on `127.0.0.1` only and uses the GitHub CLI's sign-in, so there is nothing
else to sign in to.

## 6. Tell them what is next

In two or three lines:

- The Reviews page lists the pull requests that wait for them. **Review with agent** on any of them starts a review.
- From any agent session: "review owner/repo#123 with storyview" writes the review into the app and answers with its link.
- Nothing is sent to GitHub until they press Submit on a review.
