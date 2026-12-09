"use client";

import { Button } from "@ui-sdk/react/button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteWorktree, stopReview } from "@/app/actions";
import type { Target } from "@/lib/agents";
import { agentStates } from "./data";
import { Swatch } from "./swatch";

type Row = Target & { state: string; model?: string; reviewed?: string; place: string };

function SessionRows({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [problem, setProblem] = useState("");
  const act = async (action: (pull: Target) => Promise<{ error: string } | void>, row: Row) => {
    const failed = await action(row).catch(() => ({ error: "The app did not answer. Reload the page and try again." }));
    setProblem(failed?.error ?? "");
    router.refresh();
  };

  if (rows.length === 0)
    return (
      <p className="p-8 text-center text-muted-foreground">
        No sessions or worktrees. A review with an agent makes one.
      </p>
    );
  return (
    <>
      <table className="w-full text-left text-base">
        <caption className="sr-only">Agent sessions and worktrees</caption>
        <thead>
          <tr className="border-b border-border text-muted-foreground">
            {["Pull request", "Session", "Model", "Reviewed", "Worktree", ""].map((label) => (
              <th key={label} className="h-14 px-6 font-normal whitespace-nowrap">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.place} className="hover:bg-ink-800">
              <td className="h-16 px-6">
                <Link href={`/pulls/${row.owner}/${row.repository}/${row.number}`} className="hover:underline">
                  {row.owner}/{row.repository} #{row.number}
                </Link>
              </td>
              <td className="px-6 whitespace-nowrap">
                <span className="flex items-center gap-2">
                  <Swatch className={agentStates[row.state].swatch} />
                  {agentStates[row.state].label}
                </span>
              </td>
              <td className="px-6 whitespace-nowrap text-muted-foreground">{row.model ?? "—"}</td>
              <td className="px-6 whitespace-nowrap text-muted-foreground">{row.reviewed ?? "—"}</td>
              <td className="w-full max-w-0 truncate px-6 font-mono text-sm text-subtle-foreground">{row.place}</td>
              <td className="px-6 text-right whitespace-nowrap">
                {row.state === "working" || row.state === "waiting" ? (
                  <Button onClick={() => act(stopReview, row)}>End session</Button>
                ) : (
                  <Button onClick={() => act(deleteWorktree, row)}>Delete worktree</Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {problem && (
        <p role="alert" className="border-t border-border px-8 py-4 text-sm text-coral">
          {problem}
        </p>
      )}
    </>
  );
}

export { SessionRows };
