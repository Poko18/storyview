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

type Severity = "critical" | "high" | "medium" | "low";
type Verdict = "approved" | "changes" | "reviewing";

type Review = {
  id: string;
  author: string;
  avatar: string;
  repository: string;
  severity: Severity;
  verdict: Verdict;
  findings: number;
  updated: string;
};

const severities: Record<Severity, { label: string; swatch: string }> = {
  critical: { label: "Critical", swatch: "bg-coral" },
  high: { label: "High", swatch: "bg-amber" },
  medium: { label: "Medium", swatch: "bg-iris" },
  low: { label: "Low", swatch: "bg-lilac" },
};

const verdicts: Record<Verdict, { label: string; swatch: string }> = {
  approved: { label: "Approved", swatch: "bg-mint" },
  changes: { label: "Changes requested", swatch: "bg-amber" },
  reviewing: { label: "Reviewing", swatch: "bg-lilac" },
};

const reviews: Review[] = [
  {
    id: "4812",
    author: "Kiril Avenchon",
    avatar: "bg-coral",
    repository: "api-gateway",
    severity: "low",
    verdict: "approved",
    findings: 3,
    updated: "2m ago",
  },
  {
    id: "4809",
    author: "Emily Nilopher",
    avatar: "bg-iris",
    repository: "billing-core",
    severity: "high",
    verdict: "changes",
    findings: 11,
    updated: "14m ago",
  },
  {
    id: "4807",
    author: "Mimicha Micheline",
    avatar: "bg-mint",
    repository: "api-gateway",
    severity: "medium",
    verdict: "reviewing",
    findings: 6,
    updated: "31m ago",
  },
  {
    id: "4801",
    author: "Jonas Reiter",
    avatar: "bg-amber",
    repository: "web-app",
    severity: "critical",
    verdict: "changes",
    findings: 2,
    updated: "1h ago",
  },
  {
    id: "4798",
    author: "Ana Kovač",
    avatar: "bg-lilac",
    repository: "infra",
    severity: "low",
    verdict: "approved",
    findings: 0,
    updated: "3h ago",
  },
  {
    id: "4793",
    author: "Tomás Ibarra",
    avatar: "bg-sun",
    repository: "web-app",
    severity: "medium",
    verdict: "approved",
    findings: 4,
    updated: "5h ago",
  },
];

const repositories: Record<string, string> = {
  "api-gateway": "bg-coral",
  "billing-core": "bg-ink-50",
  "web-app": "bg-iris",
  infra: "bg-mint",
};

type NavItem = { label: string; icon: LucideIcon; badge?: string; current?: boolean };

const sections: { title: string; items: NavItem[] }[] = [
  {
    title: "Core",
    items: [
      { label: "Overview", icon: LayoutGridIcon },
      { label: "Reviews", icon: GitPullRequestIcon, current: true },
      { label: "Repositories", icon: FolderGit2Icon, badge: "24" },
      { label: "Rules", icon: BookOpenCheckIcon },
      { label: "Findings", icon: BugIcon },
    ],
  },
  {
    title: "Workflows",
    items: [
      { label: "Queue", icon: ListTodoIcon, badge: "12" },
      { label: "Automations", icon: WorkflowIcon },
      { label: "Reports", icon: BarChart3Icon },
    ],
  },
];

const stats = [
  {
    label: "Reviews",
    value: "1,284",
    delta: "+6.4%",
    note: "vs 1,207 last month",
    trend: [18, 19, 21, 20, 23, 24, 27, 26, 29, 31, 34, 36],
  },
  {
    label: "Findings",
    value: "8,138",
    delta: "+312",
    note: "214 awaiting triage",
    trend: [22, 21, 24, 27, 26, 29, 28, 31, 33, 32, 35, 37],
  },
  {
    label: "Time to review",
    value: "2.1m",
    delta: "−0.4m",
    note: "median per pull request",
    trend: [30, 31, 29, 30, 27, 28, 25, 26, 23, 22, 23, 20],
  },
];

const categories = [
  { label: "Bugs", share: 42, count: "3,412", swatch: "bg-iris" },
  { label: "Security", share: 28, count: "2,286", swatch: "bg-mint" },
  { label: "Performance", share: 14, count: "1,104", swatch: "bg-sun" },
  { label: "Style", share: 16, count: "1,336", swatch: "bg-ink-600" },
];

export { categories, repositories, reviews, sections, severities, stats, verdicts };
export type { Review };
