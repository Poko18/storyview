import { artifacts, sandboxed } from "@/lib/artifacts";
import { token } from "@/lib/github";
import { Markdown } from "./markdown";

// The pull request's artifacts: Markdown as the description is shown, HTML in a sandbox.
async function Artifacts({ owner, repository, number }: { owner: string; repository: string; number: number }) {
  const personal = token();
  if (!personal) return null;
  const list = await artifacts(personal, owner, repository, number).catch((error: Error) => error);
  if (list instanceof Error) return <p role="alert" className="text-sm text-coral">{list.message}</p>;
  if (!list.length) return null;
  return (
    <section aria-labelledby="artifacts-title" className="flex flex-col gap-4">
      <h2 id="artifacts-title" className="text-2xl font-medium">
        Artifacts
      </h2>
      {list.map((artifact) => (
        <article
          key={artifact.number}
          aria-labelledby={`artifact-${artifact.number}`}
          className="flex flex-col gap-4 rounded-3xl border border-border bg-surface p-8"
        >
          <header className="flex items-baseline justify-between gap-4">
            <h3 id={`artifact-${artifact.number}`} className="font-medium">
              {artifact.name}
            </h3>
            <a href={artifact.url} target="_blank" rel="noreferrer" className="text-sm text-muted-foreground hover:underline">
              On GitHub
            </a>
          </header>
          {artifact.html ? (
            <iframe
              title={artifact.name}
              sandbox=""
              srcDoc={sandboxed(artifact.body)}
              className="h-96 w-full rounded-xl border border-border"
            />
          ) : (
            <div className="text-muted-foreground">
              <Markdown text={artifact.body} />
            </div>
          )}
        </article>
      ))}
    </section>
  );
}

export { Artifacts };
