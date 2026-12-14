import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { FindingPage } from "@/components/dashboard/finding-page";
import { Shell } from "@/components/dashboard/shell";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Bone } from "@/components/dashboard/skeletons";
import { TopBar } from "@/components/dashboard/top-bar";
import { findings } from "@/lib/findings";
import { listRepairs } from "@/lib/repair";
import { excerpts } from "@/lib/scan";

type Params = Promise<{ id: string }>;

async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  // Read from this machine's database on every visit.
  await connection();
  // What is stored here belongs to whoever runs the app, not to every visitor who signs in.
  if (process.env.AUTH_GITHUB_ID)
    return <p className="text-muted-foreground">This page needs an app you run yourself.</p>;
  const finding = /^\d+$/.test(id) ? findings().find((item) => item.id === Number(id)) : undefined;
  if (!finding) notFound();
  return (
    <FindingPage
      finding={finding}
      files={excerpts(finding)}
      repair={listRepairs().find((repair) => repair.findings.includes(finding.id))}
    />
  );
}

export default function FindingRoute({ params }: { params: Params }) {
  return (
    <Shell sidebar={<Sidebar />}>
      <TopBar page="Debugging" />
      <Suspense fallback={<Bone className="h-96 w-full" />}>
        <Detail params={params} />
      </Suspense>
    </Shell>
  );
}
