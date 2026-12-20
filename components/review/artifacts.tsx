import { artifacts, sandboxed } from "@/lib/artifacts";
import { token } from "@/lib/github";
import { ArtifactCard } from "./artifact-card";
import { Markdown } from "./markdown";

// The pull request's artifacts: compact previews between description and activity, expandable in a dialog.
async function Artifacts({ owner, repository, number }: { owner: string; repository: string; number: number }) {
  const personal = token();
  if (!personal) return null;
  const list = await artifacts(personal, owner, repository, number).catch((error: Error) => error);
  if (list instanceof Error) {
    return (
      <p role="alert" className="text-sm text-coral">
        {list.message}
      </p>
    );
  }
  if (!list.length) return null;
  return (
    <section aria-label="Artifacts" className="@container">
      <div className={list.length > 1 ? "grid gap-4 @5xl:grid-cols-2" : "flex flex-col gap-4"}>
        {list.map((artifact) => (
          <ArtifactCard
            key={artifact.number}
            number={artifact.number}
            name={artifact.name}
            url={artifact.url}
            html={artifact.html ? sandboxed(artifact.body) : undefined}
          >
            {artifact.html ? null : <Markdown text={artifact.body} />}
          </ArtifactCard>
        ))}
      </div>
    </section>
  );
}

export { Artifacts };
