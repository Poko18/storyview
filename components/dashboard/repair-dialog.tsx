"use client";

import { Button } from "@ui-sdk/react/button";
import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { repair } from "@/app/actions";
import { agents, efforts } from "@/lib/agents";
import type { Finding } from "@/lib/findings";
import { Choices } from "./choices";

const ways = ["Together", "One by one"];

// Starts repairs of findings: one session for all of them in a repository, or one per finding.
function RepairDialog({ findings, onClose }: { findings: Finding[]; onClose: (started: boolean) => void }) {
  const router = useRouter();
  const [way, setWay] = useState(ways[0]);
  const [model, setModel] = useState("Sonnet 5.5");
  const [effort, setEffort] = useState("Medium");
  const [problem, setProblem] = useState("");
  const together = way === ways[0];
  const places = new Set(findings.map((finding) => `${finding.repository}@${finding.branch}`)).size;
  const sessions = together ? places : findings.length;

  return (
    <Dialog open={findings.length > 0} onOpenChange={(open) => !open && onClose(false)}>
      <DialogBackdrop />
      <DialogContent data-variant="form">
        <DialogTitle>
          Repair {findings.length} {findings.length === 1 ? "finding" : "findings"}
        </DialogTitle>
        <form
          className="flex flex-col gap-5"
          onSubmit={async (event) => {
            event.preventDefault();
            const failed = await repair(
              findings.map((finding) => finding.id),
              together,
              model,
              effort,
            ).catch(() => ({ error: "The app did not answer." }));
            setProblem(failed?.error ?? "");
            if (failed?.error) return;
            onClose(true);
            router.refresh();
          }}
        >
          <DialogDescription className="text-muted-foreground">
            Each session gets a new local branch from the newest commit of the branch its findings were found on. The
            agent runs in auto mode: it changes files, runs the checks and commits each fix. Pushing is refused, so
            nothing leaves this machine.
          </DialogDescription>
          <Choices
            rows={[
              ...(findings.length > 1 ? [["Sessions", ways, way, setWay] as const] : []),
              ["Model", Object.keys(agents["Claude Code"]), model, setModel],
              ["Effort", efforts, effort, setEffort],
            ]}
          />
          <p className="text-sm text-subtle-foreground">
            {sessions} {sessions === 1 ? "session" : "sessions"}
            {together && places > 1 ? ", one per repository and branch." : "."}
            {sessions > 3 && " Three run at once, the others wait their turn."}
          </p>
          {problem && (
            <p role="alert" className="text-sm text-coral">
              {problem}
            </p>
          )}
          <p className="flex justify-end gap-3">
            <Button type="button" onClick={() => onClose(false)}>
              Cancel
            </Button>
            <Button type="submit" data-variant="primary">
              Start repair
            </Button>
          </p>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export { RepairDialog };
