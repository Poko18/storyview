"use client";

import { Button } from "@ui-sdk/react/button";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { mergePull, setPullState } from "@/app/actions";

type Mine = { owner: string; repository: string; number: number; draft: boolean };

// For your own open pull requests: to draft, back to ready, or closed. Closing asks once more. `merge` is the
// commit one that is ready to merge is at: merging it asks once more too.
function PullState({ pulls, merge }: { pulls: Mine[]; merge?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [merging, setMerging] = useState(false);
  const [problem, setProblem] = useState("");
  const many = pulls.length > 1 ? ` ${pulls.length}` : "";
  const run = async (to: "draft" | "ready" | "closed", which: Mine[]) => {
    setBusy(true);
    const answers = await Promise.all(
      which.map((pull) => setPullState(pull, to).catch(() => ({ error: "The app did not answer." }))),
    );
    setProblem(answers.find((answer) => answer?.error)?.error ?? "");
    setSure(false);
    setBusy(false);
    router.refresh();
  };
  const drafts = pulls.filter((pull) => pull.draft);
  const ready = pulls.filter((pull) => !pull.draft);

  return (
    <>
      {merge && pulls.length === 1 && (
        <Button
          data-variant="primary"
          disabled={busy}
          onBlur={() => setMerging(false)}
          onClick={async () => {
            if (!merging) return setMerging(true);
            setBusy(true);
            const answer = await mergePull(pulls[0], merge).catch(() => ({ error: "The app did not answer." }));
            setProblem(answer?.error ?? "");
            setMerging(false);
            setBusy(false);
            router.refresh();
          }}
        >
          {merging ? "Really merge?" : "Merge"}
        </Button>
      )}
      {ready.length > 0 && (
        <Button disabled={busy} onClick={() => run("draft", ready)}>
          {many ? `Convert ${ready.length} to draft` : "Convert to draft"}
        </Button>
      )}
      {drafts.length > 0 && (
        <Button disabled={busy} onClick={() => run("ready", drafts)}>
          {many ? `Mark ${drafts.length} ready for review` : "Ready for review"}
        </Button>
      )}
      <Button
        disabled={busy}
        className={sure ? "text-coral" : ""}
        onBlur={() => setSure(false)}
        onClick={() => (sure ? run("closed", pulls) : setSure(true))}
      >
        {sure ? `Really close${many}?` : `Close${many}`}
      </Button>
      {problem && (
        <span role="alert" className="text-sm text-coral">
          {problem}
        </span>
      )}
    </>
  );
}

export { PullState };
