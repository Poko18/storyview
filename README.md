# Proactive Reviewer

A dashboard for code review activity across your GitHub repositories: recent pull requests, review verdicts, CI status and open review threads.

## Run it yourself

You need Node.js 22 and a GitHub token. With the [GitHub CLI](https://cli.github.com) signed in:

```bash
npm install
GITHUB_TOKEN=$(gh auth token) npm run dev
```

Open http://127.0.0.1:3000. The dashboard shows every organization and repository the token can read.

A personal access token works too. It needs read access to your repositories and, to list organizations, `read:org`.

### What to know

- **There is no sign-in in this mode.** Anyone who can reach the page sees what the token sees, so the server listens on `127.0.0.1` only. Put it behind your own authentication before you expose it.
- Nothing is stored. Every number is read live from GitHub and cached for a few minutes.
- Organizations that restrict tokens or the GitHub CLI do not appear.

## Multi-user hosting

Leave `GITHUB_TOKEN` empty and people sign in through a GitHub App instead. Sign-in works. Loading pull requests in this mode is not built yet. See `.env.example` for the variables.

## Development

```bash
npm run lint   # ESLint and @shadcn/lint, which rejects colors and values outside the theme
npm run build
```

The brand palette and the ui-sdk theme live in `app/globals.css`. `AGENTS.md` has the rules for working in this codebase.
