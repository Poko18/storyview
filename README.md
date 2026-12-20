<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/logo-dark.png" />
    <img src="site/logo-light.png" alt="Storyview" width="440" />
  </picture>
</p>

<h3 align="center">Review the change, not the diff.</h3>
<p align="center">Your agent summarizes the pull request and maps it into parts, with comments ready to send.</p>
<p align="center"><a href="https://poko18.github.io/storyview/">Website</a> · <a href="site/setup.md">Setup steps</a></p>

![The Reviews page: pull requests that wait for you, with verdicts, checks and the agent's state](site/dashboard.jpg)

## Set up

Paste this into your coding agent:

```text
Set up Storyview for me: read https://poko18.github.io/storyview/setup.md and follow it.
```

It installs the app and the review skill. You need Node.js 22.18 or newer, git and the
[GitHub CLI](https://cli.github.com), signed in. Agent reviews inside the app also need
[Claude Code](https://claude.com/claude-code), signed in.

Or by hand:

```bash
git clone https://github.com/Poko18/storyview && cd storyview
npm install
npm run app
```

`npm run app` starts the app, and builds it first when its files changed since the last build. Open the address on
the `Local:` line, `http://127.0.0.1:3000` by default. If port 3000 is taken, run `PORT=3001 npm run app`. After
each `git pull`, stop it and run `npm run app` again to build the new version. If `npm install` prints an `ERESOLVE`
peer dependency warning, you can ignore it.

On a Mac, `npm run mac` makes `Storyview.app` in `~/Applications`: a Dock icon and a window instead of a terminal and a
browser tab. Opening it starts the app as `npm run app` does, and quitting it stops the app. While it runs, it posts
the notifications of macOS, and a click on one opens its pull request in the window. Run `npm run mac` again after a
change to `macos/`.

## What it does

- **Track.** Every pull request that waits for your review, across your organizations, with verdicts, checks and
  the agent's state. A notification tells you when someone asks.
- **Map.** Press **Review with agent**. It reads the change in a worktree of your clone and maps it: what it does,
  the parts in order, the risk in each, the code that matters and the comments it suggests.
- **Send.** Keep the comments you agree with, edit the rest, pick a verdict. Nothing reaches GitHub until you press
  Submit.
- **Automations.** Start a review by itself when yours is requested, and notify you in the app or on macOS.
- **Your own pull requests.** The agent works through the feedback, commits each fix and drafts the replies. It
  pushes nothing.
- **Activity.** Everything that happened on the pull requests of your organizations in the last three months:
  **Pulse** counts it by day, week or month, **Lifecycles** draws each pull request from opening to merge, and
  **Hand-offs** shows who reviews whom.
- **Debugging, Sessions, Usage.** A bug finder, every agent session on this machine, and what it all costs in tokens.

## What the agent may do

A pull request holds someone else's code, so the review agent loads no settings, hooks or MCP servers, may only read
the checkout and write its review, and cannot run programs or reach the network. For people you trust, pick
**Auto** under Permissions and it can run the tests.

## Settings

The app listens on `127.0.0.1` and uses the GitHub CLI's sign-in. `.env.example` lists the rest, all optional:
`GITHUB_TOKEN` instead of the GitHub CLI, and `REVIEW_REPOS` for clones it does not find in your home folder, three levels down (a repository it does not find is cloned once into `~/.storyview/clones`, without the old versions of its files).

The app keeps its files in `~/.storyview`: the database `storyview.db`, the agents' worktrees in `worktrees`, the
repositories it cloned in `clones`, the bug finder's scans in `scans`, and the macOS notifier `Storyview.app`. To keep
the database somewhere else, set `STORYVIEW_DB` to the path of the file.

From your own agent: `npm run skill` links the `storyview` skill into Claude Code and Codex. Then ask it to "review
owner/repo#123 with storyview".

## Development

`npm run dev` starts the app with hot reload, on the next free port when 3000 is taken.

```bash
npm run dev
npm run lint
npm test
npm run build
```

`site/` is the website, deployed to GitHub Pages. The UI is built with ui-sdk, the palette lives in
`app/globals.css`, and `AGENTS.md` has the rules for working here.

## License

AGPL-3.0. See [LICENSE](LICENSE).
