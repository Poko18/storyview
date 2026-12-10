import {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTitle,
} from "@ui-sdk/react/timeline";
import { CircleAlertIcon, CircleCheckIcon } from "lucide-react";
import type { Finding, Fix } from "@/lib/findings";
import { Diff } from "./diff";

// The lines as they are and as they should be, in the form the diff view reads.
const patch = (fix: Fix) => {
  const rows = (text: string, sign: string) => (text ? text.split("\n").map((row) => sign + row) : []);
  const [before, after] = [rows(fix.before, "-"), rows(fix.after, "+")];
  return [`@@ -${fix.line},${before.length} +${fix.line},${after.length} @@`, ...before, ...after].join("\n");
};
const place = (file: string, line: number) => `${file}${line > 0 ? `:${line}` : ""}`;

function Source({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <figure className="min-w-0 overflow-hidden rounded-2xl border border-border bg-ink-800">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 font-mono text-sm text-subtle-foreground">
        {label}
      </figcaption>
      {children}
    </figure>
  );
}

// A finding told like a review: what it costs, how the code gets there with the lines that show it,
// and the change that would fix it.
function FindingStory({ finding }: { finding: Finding }) {
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {finding.impact && <p className="text-lg">{finding.impact}</p>}
      <p className="whitespace-pre-wrap text-muted-foreground">{finding.detail}</p>

      {finding.steps.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="font-medium">How it goes wrong</h3>
          <Timeline aria-label="How it goes wrong">
            {finding.steps.map((step, index) => (
              <TimelineItem key={index}>
                <TimelineMarker className="text-sm text-lilac">{index + 1}</TimelineMarker>
                <TimelineConnector />
                <TimelineTitle className="font-normal">{step.note}</TimelineTitle>
                {step.code && (
                  <TimelineDescription>
                    <Source
                      label={
                        <>
                          {place(step.file, step.line)}
                          {step.checked ? (
                            <span className="flex items-center gap-1.5 font-sans text-mint">
                              <CircleCheckIcon aria-hidden="true" className="size-4" />
                              Found in the file
                            </span>
                          ) : (
                            <span className="flex items-center gap-1.5 font-sans text-amber">
                              <CircleAlertIcon aria-hidden="true" className="size-4" />
                              Not found in the file as quoted
                            </span>
                          )}
                        </>
                      }
                    >
                      <pre className="overflow-x-auto px-4 py-3 font-mono text-sm leading-6">{step.code}</pre>
                    </Source>
                  </TimelineDescription>
                )}
              </TimelineItem>
            ))}
          </Timeline>
        </section>
      )}

      {(finding.suggestion || finding.fixes.length > 0) && (
        <section className="flex flex-col gap-3">
          <h3 className="font-medium">Suggested change</h3>
          {finding.suggestion && <p className="whitespace-pre-wrap text-muted-foreground">{finding.suggestion}</p>}
          {finding.fixes.map((fix, index) => (
            <Source key={index} label={place(fix.file, fix.line)}>
              <Diff patch={patch(fix)} />
            </Source>
          ))}
        </section>
      )}
    </div>
  );
}

export { FindingStory, Source };
