import { connection } from "next/server";
import { Suspense } from "react";
import { FindingPage } from "@/components/dashboard/finding-page";
import { findings } from "@/lib/findings";
import { listRepairs } from "@/lib/repair";
import { excerpts } from "@/lib/scan";

type Params = Promise<{ id: string }>;

async function Loaded({ params }: { params: Params }) {
  const { id } = await params;
  await connection();
  if (process.env.AUTH_GITHUB_ID) return null;
  const finding = /^\d+$/.test(id) ? findings().find((item) => item.id === Number(id)) : undefined;
  return finding ? (
    <FindingPage
      modal
      finding={finding}
      files={excerpts(finding)}
      repair={listRepairs().find((repair) => repair.findings.includes(finding.id))}
    />
  ) : null;
}

export default function FindingModal({ params }: { params: Params }) {
  return (
    <Suspense>
      <Loaded params={params} />
    </Suspense>
  );
}
