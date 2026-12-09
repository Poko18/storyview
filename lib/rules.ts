import { agents, efforts, type Target } from "./agents.ts";
import { db } from "./db.ts";

// A standing instruction for the agent, an automatic start of a review, or both. `repository` is
// "owner/name", "owner/*", or empty for every repository.
type Rule = {
  id: number;
  name: string;
  on: boolean;
  repository: string;
  instructions: string;
  // Start a review by itself when your review is requested, with the choices below.
  start: boolean;
  model: string;
  effort: string;
  auto: boolean;
};

const AGENT = "Claude Code";

// A rule comes from a form, so every field is checked before it is stored.
function clean(input: Partial<Rule>): Omit<Rule, "id"> {
  const rule = {
    name: String(input.name ?? "").trim(),
    on: input.on !== false,
    repository: String(input.repository ?? "").trim(),
    instructions: String(input.instructions ?? "").trim(),
    start: input.start === true,
    model: String(input.model ?? ""),
    effort: String(input.effort ?? ""),
    auto: input.auto === true,
  };
  if (!rule.name || rule.name.length > 100) throw new Error("Give the rule a name of up to 100 characters.");
  if (!/^$|^[\w.-]+\/([\w.-]+|\*)$/.test(rule.repository))
    throw new Error("Write the repository as owner/name or owner/*, or leave it empty for every repository.");
  if (rule.instructions.length > 4000) throw new Error("Instructions can be up to 4000 characters.");
  if (!rule.instructions && !rule.start) throw new Error("Add instructions, or turn on the automatic review.");
  if (!Object.hasOwn(agents[AGENT], rule.model) || !efforts.includes(rule.effort))
    throw new Error("Unknown model or effort.");
  return rule;
}

const rules = () =>
  (db().prepare("SELECT id, rule FROM rules ORDER BY id").all() as { id: number; rule: string }[]).map((row): Rule => ({
    ...JSON.parse(row.rule),
    id: row.id,
  }));

function saveRule(input: Partial<Rule>) {
  const rule = JSON.stringify(clean(input));
  if (input.id === undefined) db().prepare("INSERT INTO rules (rule) VALUES (?)").run(rule);
  else db().prepare("UPDATE rules SET rule = ? WHERE id = ?").run(rule, Number(input.id));
}

const removeRule = (id: number) => void db().prepare("DELETE FROM rules WHERE id = ?").run(Number(id));

function matches(rule: Rule, pull: Target) {
  const pattern = rule.repository.toLowerCase();
  const name = `${pull.owner}/${pull.repository}`.toLowerCase();
  return !pattern || (pattern.endsWith("/*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern);
}

const applying = (pull: Target) => rules().filter((rule) => rule.on && matches(rule, pull));

// What every review of this pull request is told, from the rules that are on.
const standing = (pull: Target) =>
  applying(pull)
    .filter((rule) => rule.instructions)
    .map((rule) => `${rule.name}:\n${rule.instructions}`)
    .join("\n\n");

// The rule that starts a review of this pull request by itself, if one does. The first one wins.
function starter(pull: Target) {
  const rule = applying(pull).find((item) => item.start);
  return rule && { agent: AGENT, model: rule.model, effort: rule.effort, auto: rule.auto };
}

export { removeRule, rules, saveRule, standing, starter };
export type { Rule };
