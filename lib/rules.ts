import { agents, efforts, type Target } from "./agents.ts";
import { db } from "./db.ts";

// A standing instruction for the agent, an automatic start of a review, or both.
type Rule = {
  id: number;
  name: string;
  on: boolean;
  // Each "owner/name" or "owner/*". Empty for every repository.
  repositories: string[];
  // Logins of the people whose pull requests it applies to. Empty for anyone.
  authors: string[];
  // The instructions apply only while your review is requested, not to every review you start.
  requested: boolean;
  instructions: string;
  // Start a review by itself when your review is requested, with the choices below.
  start: boolean;
  model: string;
  effort: string;
  auto: boolean;
  // The ready-made rule (lib/presets.ts) this one was switched on from.
  preset?: string;
};

const AGENT = "Claude Code";

const names = (value: unknown) => [...new Set((Array.isArray(value) ? value : []).map((item) => String(item).trim()))];

// A rule comes from a form, so every field is checked before it is stored.
function clean(input: Partial<Rule>): Omit<Rule, "id"> {
  const rule = {
    name: String(input.name ?? "").trim(),
    on: input.on !== false,
    repositories: names(input.repositories),
    authors: names(input.authors),
    requested: input.requested === true,
    instructions: String(input.instructions ?? "").trim(),
    start: input.start === true,
    model: String(input.model ?? ""),
    effort: String(input.effort ?? ""),
    auto: input.auto === true,
    preset: typeof input.preset === "string" ? input.preset.slice(0, 40) : undefined,
  };
  if (!rule.name || rule.name.length > 100) throw new Error("Give the rule a name of up to 100 characters.");
  if (!rule.repositories.every((name) => /^[\w.-]+\/([\w.-]+|\*)$/.test(name)))
    throw new Error("Pick each repository as owner/name or owner/*, or none for every repository.");
  if (!rule.authors.every((login) => /^[\w-]+(\[bot\])?$/.test(login))) throw new Error("Pick authors by their login.");
  if (rule.instructions.length > 4000) throw new Error("Instructions can be up to 4000 characters.");
  if (!rule.instructions && !rule.start) throw new Error("Add instructions, or turn on the automatic review.");
  if (!Object.hasOwn(agents[AGENT], rule.model) || !efforts.includes(rule.effort))
    throw new Error("Unknown model or effort.");
  return rule;
}

const rules = () =>
  (db().prepare("SELECT id, rule FROM rules ORDER BY id").all() as { id: number; rule: string }[]).map((row): Rule => ({
    repositories: [],
    authors: [],
    requested: false,
    ...JSON.parse(row.rule),
    id: row.id,
  }));

function saveRule(input: Partial<Rule>) {
  const rule = JSON.stringify(clean(input));
  if (input.id === undefined) db().prepare("INSERT INTO rules (rule) VALUES (?)").run(rule);
  else db().prepare("UPDATE rules SET rule = ? WHERE id = ?").run(rule, Number(input.id));
}

const removeRule = (id: number) => void db().prepare("DELETE FROM rules WHERE id = ?").run(Number(id));

function matches(rule: Rule, pull: Target, author: string) {
  const name = `${pull.owner}/${pull.repository}`.toLowerCase();
  const inside = (pattern: string) =>
    pattern.endsWith("/*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern;
  return (
    (!rule.repositories.length || rule.repositories.some((pattern) => inside(pattern.toLowerCase()))) &&
    (!rule.authors.length || rule.authors.some((login) => login.toLowerCase() === author.toLowerCase()))
  );
}

const applying = (pull: Target, author: string) => rules().filter((rule) => rule.on && matches(rule, pull, author));

// What every review of this pull request is told, from the rules that are on.
const standing = (pull: Target, author: string, requested: boolean) =>
  applying(pull, author)
    .filter((rule) => rule.instructions && (requested || !rule.requested))
    .map((rule) => `${rule.name}:\n${rule.instructions}`)
    .join("\n\n");

// The rule that starts a review by itself when your review of this pull request is requested, if one
// does. The first one wins.
function starter(pull: Target, author: string) {
  const rule = applying(pull, author).find((item) => item.start);
  return rule && { agent: AGENT, model: rule.model, effort: rule.effort, auto: rule.auto };
}

export { removeRule, rules, saveRule, standing, starter };
export type { Rule };
