import type { Rule } from "./rules.ts";

// Rules that come with the app. Switching one on stores it as a rule of your own, which you can then edit.
const presets: { id: string; name: string; about: string; rule: Partial<Rule> }[] = [
  {
    id: "first-pass",
    name: "First pass on every request",
    about: "When your review is requested, an agent reads the pull request first and leaves you its story.",
    rule: { start: true, model: "Sonnet 5.5", effort: "Medium" },
  },
  {
    id: "bots",
    name: "Dependency updates",
    about: "A quick, cheap review of pull requests opened by Dependabot or Renovate.",
    rule: {
      authors: ["dependabot[bot]", "renovate[bot]"],
      start: true,
      model: "Haiku 5.5",
      effort: "Low",
      instructions:
        "This is an automated dependency update. Read the changelog of each bumped package between the two versions. Say whether a breaking change touches code in this repository, and name the files.",
    },
  },
  {
    id: "tests",
    name: "Missing tests",
    about: "Every review says which changed behavior has no test.",
    rule: {
      instructions:
        "For each behavior this pull request changes, check that a test would fail without the change. List the ones with no such test, with the file and the case you would add.",
    },
  },
  {
    id: "security",
    name: "Security pass",
    about: "Every review looks for secrets, injection and missing permission checks.",
    rule: {
      instructions:
        "Look for secrets in the diff, input that reaches a query, a shell or a file path unchecked, and endpoints that skip the permission check their neighbors have. Report only what you can point to in the code.",
    },
  },
  {
    id: "breaking",
    name: "Breaking changes",
    about: "Every review flags changes to a public API, a database schema or a config format.",
    rule: {
      instructions:
        "Say whether this changes a public API, a database schema, a file format or a config key. For each, name who has to change something after it merges, and whether the pull request says so.",
    },
  },
  {
    id: "brief",
    name: "Short, concrete comments",
    about: "Suggested comments stay to one point each, with the change to make.",
    rule: {
      instructions:
        "Write each suggested comment as one point in at most three sentences, and say what to change. Leave out praise and remarks about style that a formatter would settle.",
    },
  },
];

export { presets };
