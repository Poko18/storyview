// The command line agents a review can run on: the model names the page shows, and what each CLI calls them.
const agents: Record<string, Record<string, string>> = {
  "Claude Code": { "Fable 5.2": "fable", "Opus 5.5": "opus", "Sonnet 5.5": "sonnet", "Haiku 5.5": "haiku" },
  Antigravity: {
    "Gemini 4 Neon": "gemini-4-neon",
    "Gemini 4 Carbon": "gemini-4-carbon",
    "Gemini 4 Hydrogen": "gemini-4-hydrogen",
  },
  Codex: {
    "GPT-6.3 Astra": "gpt-6.3-astra",
    "GPT-6.2 Sol": "gpt-6.2-sol",
    "GPT-6.1 Sol": "gpt-6.1-sol",
    "GPT-6 Luna": "gpt-6-luna",
    "GPT-5.6 Luna": "gpt-5.6-luna",
  },
};
const efforts = ["Low", "Medium", "High", "XHigh", "Max"];
const agentEfforts: Record<string, Record<string, readonly string[]>> = {
  "Claude Code": { "*": efforts },
  Antigravity: {
    "*": ["Low", "Medium", "High", "XHigh"],
    "Gemini 4 Carbon": ["Low", "Medium", "High"],
  },
  Codex: { "*": ["Low", "Medium", "High", "XHigh", "Max"] },
};
const defaultAgent = "Claude Code";
const defaults: Record<string, string> = {
  "Claude Code": "Opus 5.5",
  Antigravity: "Gemini 4 Neon",
  Codex: "GPT-6.3 Astra",
};

const effortsOf = (agent: string, model?: string): readonly string[] => {
  const byModel = agentEfforts[agent];
  if (!byModel) return efforts;
  return (model && Object.hasOwn(byModel, model) ? byModel[model] : byModel["*"]) ?? efforts;
};
const defaultModel = (agent: string) => defaults[agent] ?? Object.keys(agents[agent] ?? {})[0] ?? "";
const fitEffort = (agent: string, model: string, current: string) => {
  const allowed = effortsOf(agent, model);
  return allowed.includes(current) ? current : allowed.includes("High") ? "High" : allowed[0];
};
const validChoice = (agent: string, model: string, effort: string) =>
  Object.hasOwn(agents, agent) && Object.hasOwn(agents[agent], model) && effortsOf(agent, model).includes(effort);

type Target = { owner: string; repository: string; number: number };

// A scan of the bug finder has an agent session too. It is kept with the others under a name no
// repository on GitHub can have.
const scanTarget = (id: number): Target => ({ owner: "-", repository: "scan", number: id });
const repairTarget = (id: number): Target => ({ owner: "-", repository: "repair", number: id });

// A pull request as "owner/repository#number", the name the database and the sessions keep it under.
const pullName = (pull: Target) => `${pull.owner}/${pull.repository}#${pull.number}`;
const pullOf = (name: string): Target | undefined => {
  const [, owner, repository, number] = /^(.+)\/(.+)#(\d+)$/.exec(name) ?? [];
  return owner ? { owner, repository, number: Number(number) } : undefined;
};
// Its page in the app, and its short name, "repository #number".
const pullPage = (name: string) => `/pulls/${name.replace("#", "/")}`;
const pullShort = (name: string) => name.slice(name.indexOf("/") + 1).replace("#", " #");

export {
  agents,
  defaultAgent,
  defaultModel,
  efforts,
  effortsOf,
  fitEffort,
  pullName,
  pullOf,
  pullPage,
  pullShort,
  repairTarget,
  scanTarget,
  validChoice,
};
export type { Target };
