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

## Speed

What GitHub answers is kept in the database, so a page shows at once from the last answer, also after a restart.
When that answer is older than a minute (a few minutes for the feed and the counts) the app fetches a new one behind the page: the header says "Getting
fresh data" while it does, redraws the page when it is in, and then says how old the data is. The app also fetches
again, once a minute, whatever a page asked for in the last half hour. A single pull request is not kept this way:
its page always reads the head commit from GitHub. When GitHub refuses, for example at its rate limit, the
pages keep showing what is saved, the header says why, and the app asks nothing for ten minutes.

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
settings: that whole block is passed on to the agent. It cannot edit files (apart from its review, under
`~/.storyview/reviews`), reach the network or run programs, and it loads no Claude settings, MCP servers or hooks: a pull request holds code from someone
else, and a line hidden in it must not be able to act as you. For a pull request from someone you trust, pick
**Auto** under Permissions when you start a review: the agent then runs in Claude Code's auto mode, where
it can run the tests, use ssh and reach the network, and Claude Code's own safety check decides on each
command. The agent is Claude Code itself, in a
terminal of its own that the Session view shows: after the review you can type there to ask it more or to
have it change the review. The session goes on until you end it. This works when you run the app yourself. A
hosted instance has no access to your clones or your agent.

### From your own agent

`npm run skill` links the `storyview` skill into Claude Code (`~/.claude/skills`) and Codex (`~/.agents/skills`).
Then, in any session: "review owner/repo#123 with storyview". The agent reviews the pull request where it runs,
saves the review to this app's database (no need for the app to be running) and answers with a link to its page.
It talks to you in plain words; when the review changes later in the conversation, it saves it again.
The page's Session view can resume a Claude Code session in the folder it ran in, with the app's limits on
tools; for Codex it shows the `codex resume` command. Set `STORYVIEW_URL` when the app is not on port 3000.

## Review requests

While the app runs, it asks GitHub once a minute which open pull requests wait for your review. A request that
arrives gives a system notification (macOS and Linux) and, once you turn it on under the bell, a browser
notification. The bell in the header of each page lists the new requests with three actions: review with an agent,
approve as it is, or dismiss. Requests that were already there when the app first looked are not announced.

The sidebar lists under **Reviews** the pull requests that wait for your review, under **Sessions** the agent
sessions that are open, and under **Findings** the scans that run. Each page lists at most eight. A sidebar too
short for that lists fewer, down to the count alone, and "Show all" leads to the page with the rest.

## Rules

The Rules page holds standing instructions for the agent and automatic reviews. A rule is limited by picking
repositories (a whole owner counts as one pick) and authors; with none picked it applies to all of them. Its
instructions are added to every review of a matching pull request, or only to reviews of pull requests that wait for
your review. A rule can also start a review by itself when your review is requested, with the model, effort and
permissions it names. Each rule has a switch, so it can be turned off without deleting it. Rules are stored in the
local database.

While the agent works, the Session view of a pull request ticks off the steps of the run (check out, read and judge,
save) and shows how many tools the agent has used and the last one.

The page opens with **ready-made** rules, such as a first pass on every request, a quick review of dependency
updates, and a security pass. A switch turns one on and stores it as a rule of yours, which you can edit. "Reset"
puts it back as it came.

## Findings

The Findings page is a bug finder. Pick up to five repositories, a branch (the default one when left empty) and what
to look for: bugs, security, performance, improvements or missing tests. For each repository the app makes a worktree
of your local clone at that branch and runs Claude Code in it without a terminal, with reading tools only and the
same limits as a review. What the agent reports lands on a board with four columns: To triage (decide), To fix (you want it fixed), Fixed
and Dismissed. Findings are grouped by repository, and the bar above the
board searches them and filters by repository, kind and severity. A finding opens in a modal over the board, and the button beside its title shows it full screen, on a page of its
own. Both have three views. **Story** tells what somebody would notice, how the code gets
there step by step with the lines that show it, and the change that would fix it. **Files** shows the files it points
at from the scanned commit, with the fix as removed and added lines and the lines of each step marked, and arrows that
show more of the file. **Session** is the agent that found it. The app looks up every quoted line in the scanned
commit and says whether it found it. A later scan is told what earlier ones reported,
so fixed and dismissed findings do not come back.

A repair fixes findings. Tick findings on the board, or press **Repair** on one, and pick **Together** (one session per
repository and branch, fixing them one after another) or **One by one** (one session per finding, three at once, the
rest waiting their turn). Each repair fetches the newest commit of the branch its findings were found on, makes a
worktree on a new local branch `storyview/repair-<n>` from it, and runs Claude Code there in auto mode: it can change
files, run the checks and commit each fix, but `git push` and changes to the remotes and git config are refused, so
nothing leaves your machine. While it works its findings sit in an **In repair** column; what it fixed moves to Fixed
with a link to the branch. The repair's page lists what became of each finding with its commit, the session, and the
diff of the branch.

**Sessions**, the other view of the page, lists the scans and repairs with their progress. A scan's or a repair's page
shows what its agent reads and says as it goes. When it ends, **Continue session** opens that same Claude Code session
in a terminal, in its worktree, to ask it more (a scan's with reading tools only). The worktree and the session stay
until you remove the scan or repair; removing a repair also deletes its branch. The organization picked in the sidebar
narrows the repositories you can scan, the scans, the repairs and the findings. Their tokens show on the Usage page.

## Usage

The Usage page adds up the tokens of every agent session, read from Claude Code's own transcripts at the end of
each turn, and shows what they would cost through the Claude API at list prices (`lib/usage.ts` holds the price
table). With a Claude subscription you are not billed per token, so the cost is a measure of use, not an invoice.

The card on top shows how much of your Claude subscription is left in each window and when it resets. Claude Code
reports this with every scan; "Check now" asks it one word with Haiku to hear it again.

## Your own pull requests

The card with reviewers, assignees and labels on a pull request page ends with **Open in VS Code**, which opens
the pull request in github.dev, as the dot key does on GitHub. For an open pull request of yours, the same card has
"Convert to draft" (or "Ready for review") and "Close". In the table, a click on a title with Command or Control
held opens the pull request on GitHub.
The same buttons appear above the table when you check rows of your own. Closing asks once more. The app refuses these
for a pull request somebody else opened.

## Activity

The Activity page shows where pull requests stand and what happened on them. One filter on top picks whose: yours
and the ones that wait for your review, only yours, only the ones to review, or everyone's (with a picker for
authors). Below it are the numbers, the open pull requests by status with the activity of each day, a board with one
card per pull request (Draft, Needs work, In review, Ready to merge), and a feed of the last two weeks grouped by day
and pull request. The feed hides your own actions and bots unless you ask for them, and marks what is new since your
last visit.

## More of a file

In the Files view each hunk has arrows that show twenty more lines of the file above or below it, as on GitHub.
The lines are read from GitHub at the head commit, once per file. A comment can go only on a line of the diff.

## Changes since a review

When a pull request gets new commits after its review, the pull request page offers **Show what changed** (the commits
and the diff from the reviewed commit to the head) and **Review the new commits**, which starts the agent with an
instruction to review only that range and say which earlier comments were addressed.
