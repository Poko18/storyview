#!/bin/sh
# Links the Storyview skill into Claude Code and Codex, so either can review a pull request for the app.
# A link, not a copy: the skill runs its script from this repository and stays up to date with it.
set -e
skill="$(cd "$(dirname "$0")" && pwd)"
for folder in "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/skills" "$HOME/.agents/skills"; do
  mkdir -p "$folder"
  if [ -e "$folder/storyview" ] && [ ! -L "$folder/storyview" ]; then
    echo "Left $folder/storyview alone: it is not a link this script made."
    continue
  fi
  ln -sfn "$skill" "$folder/storyview"
  echo "Linked $folder/storyview"
done
