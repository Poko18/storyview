# Storyview

Storyview is a code review app that runs on your machine. A coding agent reads a pull request in a worktree of
your local clone and writes it up as a story: what the change does, chapter by chapter, with the code blocks that
matter, a risk for each chapter, and the comments it would leave. You read the story, keep the comments you agree
with, and send one review to GitHub. Nothing reaches GitHub until you press Submit.

It also keeps the rest of your review work in one place: the pull requests that wait for you, the feedback on your
own pull requests, the agent sessions running on your machine, a bug finder, standing rules, and what all of it
costs in tokens.

## Run it

You need Node.js 22.18 or newer and the [GitHub CLI](https://cli.github.com), signed in (`gh auth login`). For agent
reviews you also need [Claude Code](https://claude.com/claude-code), installed and signed in (`claude`), and `git`.

```bash
npm install
npm run dev
```

Open http://127.0.0.1:3000. The app uses the GitHub CLI's sign-in, so it shows every organization and repository
you can read there. Without the GitHub CLI, set `GITHUB_TOKEN` to a personal access token that can read your
repositories (and `read:org` to list organizations).

There is no sign-in in this mode: anyone who can reach the page sees what the token sees, so the server listens on
`127.0.0.1` only. `.env.example` lists the settings, all optional.

## Reviews

**Start review** on a pull request page runs Claude Code in a worktree of your local clone, under
`~/.storyview/worktrees`, so your own branches stay as they are. The clone is looked up in the folders of
`REVIEW_REPOS`. Without one, the agent reviews from the diff alone.

- **Story.** A summary, then chapters in reading order, each with its risk, the code blocks that show it, what to
  check, and screenshots or images from the description. Routine changes are listed apart. Chapters fold once
  you tick them read.
- **Files.** The diff, with arrows that show more of a file as on GitHub. Hover a line and press + to comment.
- **Session.** The agent is Claude Code itself, in a terminal on the page. Type there to ask it more or to have it
  change the review, which the app saves at the end of each of its turns. A checklist shows where the run is.
- **New commits.** When the pull request moves on, **Show what changed** diffs from the reviewed commit, and
  **Review the new commits** sends them into the same session.

The agent's verdict and comments are a draft: edit them, tick the ones to send, and submit.

### What the agent may do

A pull request holds someone else's code, and a line hidden in it must not be able to act as you. So the agent
loads no Claude settings, hooks or MCP servers, starts with a small environment (`PATH`, `HOME`, the `ANTHROPIC_*`
and `CLAUDE_*` variables and a few more), and may only read the checkout and its git history and write its review
file. It cannot edit code, run programs or reach the network. `git push` and changes to remotes and git config
are always refused.

For a pull request from someone you trust, pick **Auto** under Permissions: the agent runs in Claude Code's auto
mode, where it can run the tests, use ssh and reach the network, and Claude Code's own safety check decides on each
command.

## Your own pull requests

A pull request page lists its **Feedback** as GitHub's conversation does: each review and comment as a card, the
threads under the review that started them, and resolved threads folded. **Address the feedback** has the agent
work through it: it checks each comment, fixes what is right, commits each fix, and drafts the replies. When the
pull request already has a review session, the feedback goes into that session, which knows the code already. It
pushes nothing: it ends with the command that pushes its commits, for you to run.

For an open pull request of yours, the page also has **Convert to draft** (or **Ready for review**) and **Close**.

## Pages

- **Reviews.** Your pull requests and the ones that wait for your review, with verdicts, checks and the agent's
  part. While the app runs it asks GitHub once a minute for new review requests, and the bell lists them with
  three actions: review with an agent, approve as it is, or dismiss.
- **Activity.** Where pull requests stand and what happened on them: numbers, a heatmap of the year, a board from
  Draft to Ready to merge, and a feed of the last two weeks.
- **Findings.** A bug finder. Pick repositories, a branch and what to look for. Each finding opens as a story of how
  the code gets there, with the fix. A **repair** fixes findings on a local branch of its own and commits each fix.
- **Sessions.** Every agent session and worktree on this machine, with each pull request's title and status.
- **Rules.** Standing instructions for the agent, limited to repositories and authors. A rule can also start a
  review by itself when your review is requested. Ready-made rules cover a first pass, dependency updates and a
  security pass.
- **Usage.** The tokens of every session, what they would cost at API list prices, and how much of your Claude
  subscription is left.

The sidebar lists the reviews you owe, the open sessions and the running scans, each with a status dot.

## From your own agent

`npm run skill` links the `storyview` skill into Claude Code (`~/.claude/skills`) and Codex (`~/.agents/skills`).
Then, in any session: "review owner/repo#123 with storyview". The agent reviews where it runs, saves the review to
this app's database (the app does not need to be running) and answers with a link to its page. Set
`STORYVIEW_URL` when the app is not on port 3000.

## Data

Reviews, drafts, rules, findings and usage live in one SQLite file, `~/.storyview/storyview.db`. What GitHub answers
is kept there too, so a page shows at once from the last answer and fetches a new one behind it. A pull request page
always reads the head commit from GitHub.

## Hosting for a team

Set `AUTH_GITHUB_ID` and people sign in through a GitHub App instead (see `.env.example`). Agent reviews need your
clones and your Claude Code, so they only work when you run the app yourself.

## Development

```bash
npm run lint   # ESLint and @shadcn/lint, which rejects colors and values outside the theme
npm test
npm run build
```

`site/` is the product page, a single HTML file that GitHub Pages serves from `main`.

The UI is built with ui-sdk. The brand palette and its theme live in
`app/globals.css`. `AGENTS.md` has the rules for working in this codebase.
