// The command line agents a review can run on: the model names the page shows, and what each CLI calls them.
const agents: Record<string, Record<string, string>> = {
  "Claude Code": { "Fable 5.2": "fable", "Opus 5.5": "opus", "Sonnet 5.5": "sonnet", "Haiku 5.5": "haiku" },
};
const efforts = ["Low", "Medium", "High", "Max"];

type Target = { owner: string; repository: string; number: number };

// A scan of the bug finder has an agent session too. It is kept with the others under a name no
// repository on GitHub can have.
const scanTarget = (id: number): Target => ({ owner: "-", repository: "scan", number: id });
const repairTarget = (id: number): Target => ({ owner: "-", repository: "repair", number: id });

export { agents, efforts, repairTarget, scanTarget };
export type { Target };
