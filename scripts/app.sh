#!/bin/sh
# Starts the app, built again only when its files differ from those of the last build: the tree git would commit,
# changes and new files included. Outside a git checkout, or when that tree cannot be told, it always builds.
set -e
tree=
if git rev-parse --git-dir >/dev/null 2>&1; then
  index=$(mktemp)
  trap 'rm -f "$index"' EXIT
  tree=$(cp "$(git rev-parse --git-path index)" "$index" && GIT_INDEX_FILE=$index git add -A &&
    GIT_INDEX_FILE=$index git write-tree) || tree=
  # `exec` below skips the trap.
  rm -f "$index"
fi
if [ -z "$tree" ] || [ ! -f .next/BUILD_ID ] || [ "$tree" != "$(cat .next/built-from 2>/dev/null)" ]; then
  npm run build
  if [ -n "$tree" ]; then echo "$tree" >.next/built-from; fi
fi
exec npm run start
