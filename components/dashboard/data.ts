import {
  ActivityIcon,
  BarChart3Icon,
  BugIcon,
  GitPullRequestIcon,
  PackageIcon,
  SquareTerminalIcon,
  createLucideIcon,
  type LucideIcon,
} from "lucide-react";
import type { Checks, Verdict } from "@/lib/github";

type Badge = { label: string; swatch: string };

const verdicts: Record<Verdict, Badge> = {
  approved: { label: "Approved", swatch: "bg-mint" },
  changes: { label: "Changes requested", swatch: "bg-amber" },
  required: { label: "Review required", swatch: "bg-lilac" },
  none: { label: "No verdict", swatch: "bg-ink-500" },
  draft: { label: "Draft", swatch: "bg-sun" },
  merged: { label: "Merged", swatch: "bg-iris" },
  closed: { label: "Closed", swatch: "bg-ink-600" },
};

const checks: Record<Checks, Badge> = {
  passing: { label: "Passing", swatch: "bg-mint" },
  failing: { label: "Failing", swatch: "bg-coral" },
  pending: { label: "Running", swatch: "bg-amber" },
  none: { label: "No checks", swatch: "bg-ink-600" },
};

// Where a pull request stands with the local agent, on the way from a review request to your verdict.
const agentStates: Record<string, Badge> = {
  none: { label: "Not reviewed", swatch: "bg-ink-600" },
  working: { label: "Agent at work", swatch: "bg-lilac" },
  // An automation starts it once fewer than five agents are at work.
  queued: { label: "Queued", swatch: "bg-ink-400" },
  // On the Sessions page only: Claude Code is open and idle, or has exited.
  waiting: { label: "Agent waits for you", swatch: "bg-lilac" },
  asking: { label: "Agent asks you", swatch: "bg-sun" },
  // Its turn has ended on shells or agents it left running, and it goes on when they finish.
  background: { label: "Agent waits on a run", swatch: "bg-lilac" },
  ended: { label: "Session ended", swatch: "bg-ink-500" },
  reviewed: { label: "Agent reviewed", swatch: "bg-lilac" },
  sent: { label: "Review sent", swatch: "bg-mint" },
};

// Lucide has no sideways flowchart: one box that branches into two.
const FlowchartIcon = createLucideIcon("flowchart", [
  ["rect", { x: "2", y: "9", width: "6", height: "6", rx: "1", key: "start" }],
  ["rect", { x: "16", y: "3", width: "6", height: "6", rx: "1", key: "top" }],
  ["rect", { x: "16", y: "15", width: "6", height: "6", rx: "1", key: "bottom" }],
  ["path", { d: "M8 12h3m0 0V8a2 2 0 0 1 2-2h3m-5 6v4a2 2 0 0 0 2 2h3", key: "lines" }],
]);

// An item with no `href` has no page yet. One with `needsPins` shows once a pin is set.
type NavItem = { label: string; icon: LucideIcon; href?: string; needsPins?: boolean };

const sections: { title: string; items: NavItem[] }[] = [
  {
    title: "Core",
    items: [
      { label: "Activity", icon: ActivityIcon, href: "/activity" },
      { label: "Reviews", icon: GitPullRequestIcon, href: "/" },
      { label: "Not shipped yet", icon: PackageIcon, href: "/shipping", needsPins: true },
      { label: "Debugging", icon: BugIcon, href: "/findings" },
    ],
  },
  {
    title: "Agents",
    items: [
      { label: "Sessions", icon: SquareTerminalIcon, href: "/sessions" },
      { label: "Automations", icon: FlowchartIcon, href: "/rules" },
      { label: "Usage", icon: BarChart3Icon, href: "/usage" },
    ],
  },
];

// Outcomes of a pull request, in the order lib/github.ts counts them. The heatmap shows one at a time.
const outcomes = [
  { label: "Merged", swatch: "bg-iris", fill: "fill-iris" },
  { label: "Open", swatch: "bg-mint", fill: "fill-mint" },
  { label: "Draft", swatch: "bg-sun", fill: "fill-sun" },
  { label: "Closed", swatch: "bg-ink-400", fill: "fill-ink-400" },
];

export { agentStates, checks, outcomes, sections, verdicts };
