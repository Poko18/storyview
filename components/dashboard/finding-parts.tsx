import type { Finding } from "@/lib/findings";
import type { Option } from "./picker";

const focuses: Option[] = [
  { value: "bug", label: "Bugs" },
  { value: "security", label: "Security" },
  { value: "performance", label: "Performance" },
  { value: "improvement", label: "Improvements" },
  { value: "tests", label: "Missing tests" },
];
const kindLabel = (kind: string) => focuses.find((focus) => focus.value === kind)?.label ?? kind;
const tones = { major: "text-coral", minor: "text-amber", nit: "text-muted-foreground" };

function Chip({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <span className={`rounded-full bg-ink-700 px-2.5 py-0.5 text-sm ${className}`}>{children}</span>;
}

// What a finding offers besides opening it, by where it is.
const steps: Record<Finding["status"], [label: string, to: Finding["status"]][]> = {
  new: [
    ["Keep to fix", "kept"],
    ["Dismiss", "dismissed"],
  ],
  kept: [["Fixed", "fixed"]],
  fixed: [["Reopen", "new"]],
  dismissed: [["Reopen", "new"]],
};
const task = (finding: Finding) =>
  [
    `In ${finding.repository}, ${finding.file}:${finding.line}\n${finding.title}`,
    finding.detail,
    ...finding.steps.map((step, index) => `${index + 1}. ${step.note} (${step.file}:${step.line})\n${step.code}`),
    `Suggested: ${finding.suggestion}`,
    ...finding.fixes.map((fix) => `${fix.file}:${fix.line}\nNow:\n${fix.before}\nInstead:\n${fix.after}`),
  ].join("\n\n");
const copy = (finding: Finding) => void navigator.clipboard?.writeText(task(finding)).catch(() => {});

export { Chip, copy, focuses, kindLabel, steps, tones };
