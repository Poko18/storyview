# Storyview

A dashboard for code review activity across your GitHub repositories: recent pull requests, review verdicts, CI status and open review threads.

## Run it yourself

You need Node.js 22.18 or newer and the [GitHub CLI](https://cli.github.com), signed in (`gh auth login`).

```bash
npm install
npm run dev
```

Open http://127.0.0.1:3000. The dashboard uses the GitHub CLI's sign-in, so it shows every organization and repository you can read there. No GitHub App and no configuration.

Without the GitHub CLI, set `GITHUB_TOKEN` to a personal access token. It needs read access to your repositories and, to list organizations, `read:org`.

### What to know

- **There is no sign-in in this mode.** Anyone who can reach the page sees what the token sees, so the server listens on `127.0.0.1` only. Put it behind your own authentication before you expose it.
- Nothing is stored. Every number is read live from GitHub and cached for a few minutes.
- Organizations that restrict tokens or the GitHub CLI do not appear.

## Multi-user hosting

Set `AUTH_GITHUB_ID` and people sign in through a GitHub App instead. Sign-in works. Loading pull requests in this mode is not built yet. See `.env.example` for the variables.

## Development

```bash
npm run lint   # ESLint and @shadcn/lint, which rejects colors and values outside the theme
npm run build
```

The brand palette and the ui-sdk theme live in `app/globals.css`. `AGENTS.md` has the rules for working in this codebase.

## Agent reviews

On a pull request page, **Start review** runs a coding agent on your machine and saves what it writes. Nothing is
sent to GitHub. It needs:

- The [Claude Code](https://claude.com/claude-code) command line tool, installed and signed in (`claude`).
- `git`, and a local clone of the repository in one of the folders in `REVIEW_REPOS` (see `.env.example`). The
  agent works in a worktree of that clone, under `~/.storyview/worktrees`, so your branches stay as they
  are. Without a clone it reviews from the diff alone.

The agent may read and search the code and read its git history. That history is the one of your local
clone, with its other branches and stashes, so read a suggested comment before you send it. It starts with a small environment
(`PATH`, `HOME`, the `ANTHROPIC_*` and `CLAUDE_*` variables and a few more), so other secrets of the app's
environment stay out of its reach. If your Claude sign-in needs more, put it in `env` of your Claude
settings: that whole block is passed on to the agent. It cannot edit files, reach the network or run programs, and it loads no Claude settings, MCP servers or hooks: a pull request holds code from someone
else, and a line hidden in it must not be able to act as you. For a pull request from someone you trust, pick
**Auto** under Permissions when you start a review: the agent then runs in Claude Code's auto mode, where
it can run the tests, use ssh and reach the network, and Claude Code's own safety check decides on each
command. The agent is Claude Code itself, in a
terminal of its own that the Session view shows: after the review you can type there to ask it more or to
have it change the review. The session goes on until you end it. This works when you run the app yourself. A
hosted instance has no access to your clones or your agent.

## Review requests

While the app runs, it asks GitHub once a minute which open pull requests wait for your review. A request that
arrives gives a system notification (macOS and Linux) and, once you turn it on under the bell, a browser
notification. The bell in the header of each page lists the new requests with three actions: review with an agent,
approve as it is, or dismiss. Requests that were already there when the app first looked are not announced.

## Rules

The Rules page holds standing instructions for the agent and automatic reviews, per repository (`owner/name`,
`owner/*`, or every repository). A rule's instructions are added to every review of a matching pull request. A rule
can also start a review by itself when your review is requested, with the model, effort and permissions it names.
Each rule has a switch, so it can be turned off without deleting it. Rules are stored in the local database.

## Usage

The Usage page adds up the tokens of every agent session, read from Claude Code's own transcripts at the end of
each turn, and shows what they would cost through the Claude API at list prices (`lib/usage.ts` holds the price
table). With a Claude subscription you are not billed per token, so the cost is a measure of use, not an invoice.

## Overview

The Overview page shows your open pull requests grouped by what holds them (conflicts, failing checks, requested
changes, open threads, no reviewer, waiting, ready to merge, draft), and a feed of the last two weeks on every pull
request you are part of: commits, comments, reviews, merges and review requests. The feed hides your own actions and
bots unless you ask for them, and marks what is new since your last visit.

## Changes since a review

When a pull request gets new commits after its review, the pull request page offers **Show what changed** (the commits
and the diff from the reviewed commit to the head) and **Review the new commits**, which starts the agent with an
instruction to review only that range and say which earlier comments were addressed.
