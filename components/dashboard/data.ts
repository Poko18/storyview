import {
  BarChart3Icon,
  BookOpenCheckIcon,
  BugIcon,
  FolderGit2Icon,
  GitPullRequestIcon,
  LayoutGridIcon,
  ListTodoIcon,
  WorkflowIcon,
  type LucideIcon,
} from "lucide-react";
import type { Checks, Verdict } from "@/lib/github";

type Badge = { label: string; swatch: string };

const verdicts: Record<Verdict, Badge> = {
  approved: { label: "Approved", swatch: "bg-mint" },
  changes: { label: "Changes requested", swatch: "bg-amber" },
  required: { label: "Review required", swatch: "bg-lilac" },
  none: { label: "No review", swatch: "bg-ink-500" },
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
  working: { label: "Agent at work", swatch: "bg-amber" },
  reviewed: { label: "Agent reviewed", swatch: "bg-lilac" },
  sent: { label: "Review sent", swatch: "bg-mint" },
};

type NavItem = { label: string; icon: LucideIcon; current?: boolean };

const sections: { title: string; items: NavItem[] }[] = [
  {
    title: "Core",
    items: [
      { label: "Overview", icon: LayoutGridIcon },
      { label: "Reviews", icon: GitPullRequestIcon, current: true },
      { label: "Repositories", icon: FolderGit2Icon },
      { label: "Rules", icon: BookOpenCheckIcon },
      { label: "Findings", icon: BugIcon },
    ],
  },
  {
    title: "Workflows",
    items: [
      { label: "Queue", icon: ListTodoIcon },
      { label: "Automations", icon: WorkflowIcon },
      { label: "Reports", icon: BarChart3Icon },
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
