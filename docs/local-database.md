# Plan: local database

Status: not started. This document records the plan so that the work can start later.

## Why

Today every page load reads GitHub and keeps the answer in server memory for minutes, or for hours for past
weeks of the heatmap. That has four limits.

- The first load after a server start reads everything again. The heatmap alone takes about 7 seconds and
  about 60 requests.
- The table filters and the search box only cover the pull requests that are loaded, about 60. A click on a
  heatmap day needs its own request, which takes 1 to 2 seconds.
- GitHub search returns at most 1,000 results per query, so the heatmap reads the year week by week.
- There is no history. Questions such as "how long did review take" need data GitHub search does not return.

With a local copy, every read is a local query. Filters, sorting and the heatmap cover every pull request.

## What to store

One SQLite file, by default `~/.storyview/storyview.db`, beside the agents' worktrees and outside every checkout. Use the `node:sqlite` module that ships
with Node 22, so there is no new dependency. It prints an "experimental" warning on Node 22. If that becomes
a problem, switch to `better-sqlite3`, which has the same shape of API.

| Table | One row per | Main columns |
| --- | --- | --- |
| `pulls` | pull request | `id`, `owner`, `repository`, `number`, `title`, `url`, `author`, `state`, `is_draft`, `verdict`, `checks`, `threads`, `unresolved`, `created_at`, `updated_at`, `merged_at`, `closed_at` |
| `review_requests` | requested reviewer on a pull request | `pull_id`, `reviewer`, `is_team` |
| `people` | GitHub login | `login`, `avatar` |
| `sync` | owner | `owner`, `backfilled_from`, `synced_at` |

Indexes on `pulls(owner, created_at)`, `pulls(owner, state, updated_at)` and `review_requests(reviewer)`.

The token is never stored. It stays in memory, as today.

## How to keep it current

1. **Backfill.** On first run for an owner, read the last 12 months week by week. This is what
   `calendar` in `lib/github.ts` does today, but it keeps the full pull request, not only a count. It runs
   in the background, and the page shows what has arrived so far.
2. **Incremental sync.** Every few minutes, and when the user presses Refresh, read
   `is:pr updated:>=<synced_at>` for each owner and upsert the rows. One or two requests in the normal case.
3. **Webhooks, GitHub App mode only.** The hosted version receives `pull_request`, `pull_request_review`
   and `check_suite` events and upserts at once. Incremental sync stays as the safety net.

All three write through one `upsert(pull)` function, so a repeated or late event gives the same row.

## What changes in the code

- New `lib/db.ts`: open the file, create the tables, `upsert`, and the read queries.
- New `lib/sync.ts`: backfill and incremental sync. They reuse `graphql` and the `PullNode` query from
  `lib/github.ts`.
- `numbers`, `calendar`, `pullViews` and `openedOn` become SQL queries. The `"use cache"` layer and the
  `github` cache tag go away, because a local query needs no cache.
- The table reads rows through a server query with filters, sort and paging, in place of filtering 60 rows
  in the browser. The filter chips and presets keep their look.
- The Refresh button calls incremental sync in place of `updateTag`.

## Order of work

Done so far: `lib/db.ts` opens `~/.storyview/storyview.db` (and moves an older `data/storyview.db` there) and holds the `reviews` table (the agent's review, its
session log and your edits, one row per pull request). The steps below are still open and add the pull
request tables to the same file.

1. `lib/db.ts` with the schema, `upsert` and one test that upserts the same pull request twice.
2. Backfill and incremental sync, with a sync state the page can show ("Synced 2 minutes ago").
3. Move the heatmap and the stat cards to SQL. These are the slowest reads today.
4. Move the table to SQL, with server-side filters. Then remove the day-click request.
5. Webhooks for GitHub App mode.

Each step leaves the app working, and steps 3 and 4 can ship one at a time.

## Open questions

- **Hosted version.** SQLite on one disk fits self-hosting. The hosted version has many users and needs
  either one database file per installation or Postgres. Keep the queries in `lib/db.ts` so that the
  storage can change in one place.
- **How far back.** 12 months matches the page today. More history costs only the backfill time.
- **Data from other accounts.** In local mode the file holds whatever the user's token can read. In hosted
  mode rows must be scoped to the installation that read them.
