import { defaultAgent, modelOf, validChoice, type Target } from "./agents.ts";
import { catalog } from "./models.ts";
import { db } from "./db.ts";
import { happenings, type Happening } from "./happenings.ts";

// Where a rule tells you: in the app (the bell, and the browser's notifications) and as a notification of macOS.
const channels = ["app", "mac"] as const;
type Channel = (typeof channels)[number];

// A standing instruction for the agent, an automatic start of a review, a notification, or any of them.
type Rule = {
  id: number;
  name: string;
  on: boolean;
  // "mine" is about your own pull requests: it only notifies, of `events`. Otherwise it is about the pull
  // requests others open, and the fields below `authors` apply.
  kind?: "mine";
  events: Happening[];
  // Each "owner/name" or "owner/*". Empty for every repository.
  repositories: string[];
  // Logins of the people whose pull requests it applies to. Empty for anyone.
  authors: string[];
  // The instructions apply only while your review is requested, not to every review you start.
  requested: boolean;
  instructions: string;
  // Start a review by itself when your review is requested, with the choices below.
  start: boolean;
  agent?: string;
  model: string;
  effort: string;
  auto: boolean;
  // Tell you when a matching pull request asks for your review, and when the agent's review of it is ready
  // or the agent asks you something. Empty for never.
  notify: Channel[];
};

const names = (value: unknown) => [...new Set((Array.isArray(value) ? value : []).map((item) => String(item).trim()))];

// A rule comes from a form, so every field is checked before it is stored.
function clean(input: Partial<Rule>): Omit<Rule, "id"> {
  const mine = input.kind === "mine";
  const rule = {
    name: String(input.name ?? "").trim(),
    on: input.on !== false,
    ...(mine && { kind: "mine" as const }),
    events: mine ? happenings.filter((event) => names(input.events).includes(event)) : [],
    repositories: names(input.repositories),
    authors: names(input.authors),
    requested: input.requested === true,
    instructions: String(input.instructions ?? "").trim(),
    start: input.start === true,
    agent: String(input.agent || defaultAgent),
    model: String(input.model ?? ""),
    effort: String(input.effort ?? ""),
    auto: input.auto === true,
    notify: channels.filter((channel) => names(input.notify).includes(channel)),
  };
  if (!rule.name || rule.name.length > 100) throw new Error("Give the rule a name of up to 100 characters.");
  // One about your own pull requests with nothing ticked keeps quiet about them.
  if (mine) Object.assign(rule, { authors: [], requested: false, instructions: "", start: false, auto: false });
  if (!rule.repositories.every((name) => /^[\w.-]+\/([\w.-]+|\*)$/.test(name)))
    throw new Error("Pick each repository as owner/name or owner/*, or none for every repository.");
  if (!rule.authors.every((login) => /^[\w-]+(\[bot\])?$/.test(login))) throw new Error("Pick authors by their login.");
  if (rule.instructions.length > 4000) throw new Error("Instructions can be up to 4000 characters.");
  if (!mine && !rule.instructions && !rule.start && !rule.notify.length)
    throw new Error("Add instructions, or turn on the automatic review or a notification.");
  if (!validChoice(catalog(), rule.agent, rule.model, rule.effort)) throw new Error("Unknown agent, model or effort.");
  return rule;
}

const rules = () =>
  (db().prepare("SELECT id, rule FROM rules ORDER BY id").all() as { id: number; rule: string }[]).map((row): Rule => ({
    repositories: [],
    authors: [],
    requested: false,
    notify: [],
    events: [],
    agent: defaultAgent,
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

const applying = (pull: Target, author: string) =>
  rules().filter((rule) => rule.on && rule.kind !== "mine" && matches(rule, pull, author));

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
  if (!rule) return undefined;
  const agent = rule.agent || defaultAgent;
  // A rule saved with an older model of the family runs on the newest one, under its name.
  return { agent, model: modelOf(catalog(), agent, rule.model)?.[0] ?? rule.model, effort: rule.effort, auto: rule.auto };
}

// Where to tell you about this pull request, from every rule that is on and matches it. Until a rule of
// yours notifies at all, everything does, everywhere: as the app did before rules could.
const notifying = (pull: Target, author: string): Channel[] =>
  rules().some((rule) => rule.on && rule.kind !== "mine" && rule.notify.length)
    ? [...new Set(applying(pull, author).flatMap((rule) => rule.notify))]
    : [...channels];

// Where to tell you that `event` happened to your own pull request, from every rule for them that is on.
const notifyingMine = (pull: Target, event: Happening): Channel[] => [
  ...new Set(
    rules()
      .filter((rule) => rule.on && rule.kind === "mine" && rule.events.includes(event) && matches(rule, pull, ""))
      .flatMap((rule) => rule.notify),
  ),
];

export { notifying, notifyingMine, removeRule, rules, saveRule, standing, starter };
export type { Channel, Rule };
