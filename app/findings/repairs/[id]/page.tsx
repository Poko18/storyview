import { ArrowLeftIcon, CircleCheckIcon, CircleDashedIcon, CircleXIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Chip, tones } from "@/components/dashboard/finding-parts";
import { Source } from "@/components/dashboard/finding-story";
import { RunSession } from "@/components/dashboard/run-session";
import { Shell } from "@/components/dashboard/shell";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Bone } from "@/components/dashboard/skeletons";
import { TopBar } from "@/components/dashboard/top-bar";
import { Lines } from "@/components/review/notes";
import { findings } from "@/lib/findings";
import { branchOf, listRepairs, repairChanges } from "@/lib/repair";

type Params = Promise<{ id: string }>;

// One repair: what became of each finding, the session of its agent, and what it changed on its branch.
async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  await connection();
  if (process.env.AUTH_GITHUB_ID)
    return <p className="text-muted-foreground">This page needs an app you run yourself.</p>;
  const repair = /^\d+$/.test(id) ? listRepairs().find((item) => item.id === Number(id)) : undefined;
  if (!repair) notFound();
  const all = findings();
  const changes = await repairChanges(repair.id).catch(() => null);

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link
          href="/findings?view=sessions"
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon aria-hidden="true" className="size-4" />
          All sessions
        </Link>
        <h1 className="text-3xl font-medium tracking-tight">Repair of {repair.repository}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <code className="font-mono text-foreground">{branchOf(repair.id)}</code>
          from {repair.branch || "the default branch"}
          {repair.sha && <code className="font-mono text-subtle-foreground">{repair.sha.slice(0, 7)}</code>}
          {`${repair.model}, ${repair.effort.toLowerCase()} effort, auto permissions`}
          <span className={repair.state === "failed" ? "text-coral" : ""}>{repair.note}</span>
        </p>
      </div>

      <section aria-label="Findings of this repair" className="flex flex-col gap-3">
        <h2 className="text-xl font-medium">
          {repair.findings.length} {repair.findings.length === 1 ? "finding" : "findings"}
        </h2>
        <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-3xl border border-border bg-surface">
          {repair.findings.map((number) => {
            const finding = all.find((item) => item.id === number);
            const result = repair.results.find((item) => item.finding === number);
            return (
              <li key={number} className="flex flex-wrap items-center gap-3 px-6 py-4">
                {result?.fixed ? (
                  <CircleCheckIcon aria-label="Fixed" className="size-4 shrink-0 text-mint" />
                ) : result ? (
                  <CircleXIcon aria-label="Not fixed" className="size-4 shrink-0 text-coral" />
                ) : (
                  <CircleDashedIcon aria-label="Not done yet" className="size-4 shrink-0 text-subtle-foreground" />
                )}
                {finding ? (
                  <>
                    <Chip className={tones[finding.severity]}>{finding.severity}</Chip>
                    <Link href={`/findings/${finding.id}`} className="min-w-0 flex-1 font-medium hover:underline">
                      {finding.title}
                    </Link>
                  </>
                ) : (
                  <span className="min-w-0 flex-1 text-muted-foreground">Finding {number}, removed with its scan</span>
                )}
                {result?.commit && <code className="font-mono text-sm text-subtle-foreground">{result.commit}</code>}
                {result?.note && <p className="w-full pl-7 text-sm text-muted-foreground">{result.note}</p>}
              </li>
            );
          })}
        </ul>
      </section>

      <RunSession kind="repair" id={repair.id} />

      {changes && (
        <section aria-label="Changes" className="flex flex-col gap-3">
          <h2 className="text-xl font-medium">Changes</h2>
          <p className="text-sm text-muted-foreground">
            {changes.commits.length
              ? `${changes.commits.length} ${changes.commits.length === 1 ? "commit" : "commits"} on ${changes.branch}, in your local clone. Nothing is pushed.`
              : "No commits yet."}
          </p>
          {changes.commits.length > 0 && (
            <ul className="flex flex-col gap-1 font-mono text-sm">
              {changes.commits.map((commit) => (
                <li key={commit.hash}>
                  <span className="text-subtle-foreground">{commit.hash}</span> {commit.subject}
                </li>
              ))}
            </ul>
          )}
          {changes.files.map((file) => (
            <Source key={file.path} label={file.path}>
              <Lines path={file.path} lines={file.lines} />
            </Source>
          ))}
        </section>
      )}
    </>
  );
}

export default function RepairRoute({ params }: { params: Params }) {
  return (
    <Shell sidebar={<Sidebar />}>
      <TopBar page="Debugging" />
      <Suspense fallback={<Bone className="h-96 w-full" />}>
        <Detail params={params} />
      </Suspense>
    </Shell>
  );
}
