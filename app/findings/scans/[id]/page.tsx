import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Chip, kindLabel, tones } from "@/components/dashboard/finding-parts";
import { RunSession } from "@/components/dashboard/run-session";
import { Shell } from "@/components/dashboard/shell";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Bone } from "@/components/dashboard/skeletons";
import { TopBar } from "@/components/dashboard/top-bar";
import { findings } from "@/lib/findings";
import { listScans } from "@/lib/scan";

type Params = Promise<{ id: string }>;

// One scan: the session of its agent, and what it found.
async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  await connection();
  if (process.env.AUTH_GITHUB_ID)
    return <p className="text-muted-foreground">This page needs an app you run yourself.</p>;
  const scan = /^\d+$/.test(id) ? listScans().find((item) => item.id === Number(id)) : undefined;
  if (!scan) notFound();
  const found = findings().filter((finding) => finding.scan === scan.id);

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href="/findings" className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon aria-hidden="true" className="size-4" />
          All findings
        </Link>
        <h1 className="text-3xl font-medium tracking-tight">Scan of {scan.repository}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {scan.branch || "default branch"}
          {scan.sha && <code className="font-mono text-subtle-foreground">{scan.sha.slice(0, 7)}</code>}
          {scan.focus.split(", ").map((kind) => (
            <Chip key={kind}>{kindLabel(kind)}</Chip>
          ))}
          {scan.model && `${scan.model}, ${scan.effort.toLowerCase()} effort`}
          <span className={scan.state === "failed" ? "text-coral" : ""}>{scan.note}</span>
        </p>
      </div>
      <RunSession kind="scan" id={scan.id} />
      {found.length > 0 && (
        <section aria-label="Findings of this scan" className="flex flex-col gap-3">
          <h2 className="text-xl font-medium">
            {found.length} {found.length === 1 ? "finding" : "findings"}
          </h2>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-3xl border border-border bg-surface">
            {found.map((finding) => (
              <li key={finding.id}>
                <Link
                  href={`/findings/${finding.id}`}
                  className="flex flex-wrap items-center gap-3 px-6 py-4 hover:bg-raised"
                >
                  <Chip className={tones[finding.severity]}>{finding.severity}</Chip>
                  <span className="min-w-0 flex-1 font-medium">{finding.title}</span>
                  <span className="truncate font-mono text-sm text-subtle-foreground">
                    {finding.file}
                    {finding.line > 0 && `:${finding.line}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default function ScanRoute({ params }: { params: Params }) {
  return (
    <Shell sidebar={<Sidebar />}>
      <TopBar page="Debugging" />
      <Suspense fallback={<Bone className="h-96 w-full" />}>
        <Detail params={params} />
      </Suspense>
    </Shell>
  );
}
