// The command line agents a review can run on: the model names the page shows, and what each CLI calls them.
const agents: Record<string, Record<string, string>> = {
  "Claude Code": { "Fable 5.2": "fable", "Opus 5.5": "opus", "Sonnet 5.5": "sonnet", "Haiku 5.5": "haiku" },
  Codex: { "CLI default": "" },
};
const efforts = ["Low", "Medium", "High", "Max"];

type Target = { owner: string; repository: string; number: number };

export { agents, efforts };
export type { Target };
