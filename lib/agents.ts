type Model = { id: string; efforts: readonly string[] };
// Agent, then the model names the page shows, each with what its CLI calls it and the efforts it takes.
type Catalog = Record<string, Record<string, Model>>;

const efforts = ["Low", "Medium", "High", "XHigh", "Max"];
const cli = (id: string, levels = efforts): Model => ({ id, efforts: levels });
// The models known without asking the CLIs. `lib/models.ts` swaps in the ones they list.
const agents: Catalog = {
  "Claude Code": { "Fable 5.2": cli("fable"), "Opus 5.5": cli("opus"), "Sonnet 5.5": cli("sonnet"), "Haiku 5.5": cli("haiku") },
  Antigravity: {
    "Gemini Neon": cli("gemini-4-neon", efforts.slice(0, 4)),
    "Gemini Carbon": cli("gemini-4-carbon", efforts.slice(0, 3)),
    "Gemini Hydrogen": cli("gemini-4-hydrogen", efforts.slice(0, 4)),
  },
  Codex: {
    "GPT-6.3 Astra": cli("gpt-6.3-astra"),
    "GPT-6.2 Sol": cli("gpt-6.2-sol"),
    "GPT-6.1 Sol": cli("gpt-6.1-sol"),
    "GPT-6 Luna": cli("gpt-6-luna"),
    "GPT-5.6 Luna": cli("gpt-5.6-luna"),
  },
};
const defaultAgent = "Claude Code";
const defaults: Record<string, string> = { "Claude Code": "Opus", Antigravity: "Gemini Neon" };

// A name without its version, so a choice saved as "Opus 5.5" finds Opus 5.6 once the CLI has it.
const family = (name: string) =>
  name
    .toLowerCase()
    .replace(/\d[\d.]*/g, "")
    .replace(/[^a-z]+/g, " ")
    .trim();
// One CLI lists "GPT-5.6-Luna" for what was saved as "GPT-5.6 Luna".
const spelled = (name: string) => name.toLowerCase().replace(/[\s-]+/g, " ");
// The model of that name, or the first of its family the CLI lists.
function modelOf(catalog: Catalog, agent: string, model: string): [name: string, model: Model] | undefined {
  const models = Object.entries(catalog[agent] ?? {});
  return models.find(([name]) => spelled(name) === spelled(model)) ?? models.find(([name]) => family(name) === family(model));
}
const effortsOf = (catalog: Catalog, agent: string, model: string) => modelOf(catalog, agent, model)?.[1].efforts ?? efforts;
const defaultModel = (catalog: Catalog, agent: string) =>
  (modelOf(catalog, agent, defaults[agent] ?? "") ?? Object.entries(catalog[agent] ?? {})[0])?.[0] ?? "";
const fitEffort = (catalog: Catalog, agent: string, model: string, current: string) => {
  const allowed = effortsOf(catalog, agent, model);
  return allowed.includes(current) ? current : allowed.includes("High") ? "High" : allowed[0];
};
const validChoice = (catalog: Catalog, agent: string, model: string, effort: string) =>
  Boolean(modelOf(catalog, agent, model)?.[1].efforts.includes(effort));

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
  modelOf,
  pullName,
  pullOf,
  pullPage,
  pullShort,
  repairTarget,
  scanTarget,
  validChoice,
};
export type { Catalog, Model, Target };
