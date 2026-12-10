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

// A pull request as "owner/repository#number", the name the database and the sessions keep it under.
const pullName = (pull: Target) => `${pull.owner}/${pull.repository}#${pull.number}`;
const pullOf = (name: string): Target | undefined => {
  const [, owner, repository, number] = /^(.+)\/(.+)#(\d+)$/.exec(name) ?? [];
  return owner ? { owner, repository, number: Number(number) } : undefined;
};
// Its page in the app, and its short name, "repository #number".
const pullPage = (name: string) => `/pulls/${name.replace("#", "/")}`;
const pullShort = (name: string) => name.slice(name.indexOf("/") + 1).replace("#", " #");

export { agents, efforts, pullName, pullOf, pullPage, pullShort, repairTarget, scanTarget };
export type { Target };
