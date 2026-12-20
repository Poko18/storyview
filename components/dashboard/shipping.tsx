import type { Change, PullRef, Report } from "@/lib/shipping";

const short = (sha: string) => sha.slice(0, 7);

function PullLink({ pull }: { pull: PullRef }) {
  return (
    <a href={pull.url} target="_blank" rel="noreferrer" className="hover:underline">
      #{pull.number} {pull.title}
    </a>
  );
}

// One commit of the source: its pull request, its Jira ticket, and the review that says how to test it.
function Changes({ source, changes }: { source: string; changes: Change[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {changes.map((change) => (
        <li key={change.sha} className="flex flex-wrap items-baseline gap-x-3">
          <a
            href={`https://github.com/${source}/commit/${change.sha}`}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-sm text-subtle-foreground hover:underline"
          >
            {short(change.sha)}
          </a>
          {change.pull ? <PullLink pull={change.pull} /> : <span>{change.title}</span>}
          {change.ticket && (
            <a href={change.ticket.url} target="_blank" rel="noreferrer" className="text-sm text-muted-foreground hover:underline">
              {change.ticket.key} {change.ticket.status}
            </a>
          )}
          {change.tested && change.pull && (
            <a href={`/pulls/${source}/${change.pull.number}`} className="text-sm text-iris hover:underline">
              How to test
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3 border-t border-border px-8 py-6">
      <h3 className="text-xs font-medium tracking-widest text-subtle-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

// What one pinned image does not ship yet: the pin, the release, what merged since, and the staging images.
function ShippingCard({ report }: { report: Report }) {
  const { pin, pinned, released, releasePull, merged, unreleased, staging, sprint, problems } = report;
  return (
    <article aria-label={pin.name} className="overflow-hidden rounded-3xl border border-border bg-surface">
      <header className="flex flex-col gap-1 px-8 py-6">
        <h2 className="font-medium">{pin.name}</h2>
        <p className="text-muted-foreground">
          {pin.source} pinned in {pin.deploy}/{pin.file}
        </p>
        {problems.map((problem) => (
          <p key={problem} role="alert" className="text-sm text-coral">
            {problem}
          </p>
        ))}
      </header>
      {pinned && (
        <Part title="Pinned">
          <p>
            <span className="font-mono">{short(pinned.sha)}</span>
            {pinned.pull && (
              <>
                , set by <PullLink pull={pinned.pull} />
              </>
            )}
          </p>
          {released && (
            <p className="text-muted-foreground">
              Released in {released.tag}: <span className="font-mono">{short(released.sha)}</span>
              {released.sha === pinned.sha && ", the same commit"}
            </p>
          )}
          {releasePull && (
            <p className="text-muted-foreground">
              Release pull request: <PullLink pull={releasePull} />
            </p>
          )}
        </Part>
      )}
      {pinned && (
        <Part title={`Merged since the pin: ${merged.length}`}>
          {merged.length ? (
            <Changes source={pin.source} changes={merged} />
          ) : (
            <p className="text-muted-foreground">Nothing. The pin is the newest commit.</p>
          )}
        </Part>
      )}
      {unreleased.length > 0 && (
        <Part title={`Pinned, not released: ${unreleased.length}`}>
          <Changes source={pin.source} changes={unreleased} />
        </Part>
      )}
      {staging.map((image) => (
        <Part key={image.pull.number} title={`Staging image #${image.pull.number}`}>
          <p>
            <PullLink pull={image.pull} />
          </p>
          <p className="text-muted-foreground">
            Pins <span className="font-mono">{short(image.sha)}</span>
            {image.source && (
              <>
                , from <PullLink pull={image.source} />
              </>
            )}
            {image.lacks.length > 0 && `. It lacks ${image.lacks.length} of the commits merged since the pin.`}
          </p>
          {image.adds.length > 0 && <Changes source={pin.source} changes={image.adds} />}
        </Part>
      ))}
      {sprint.length > 0 && (
        <Part title={`In the sprint, not merged: ${sprint.length}`}>
          <ul className="flex flex-col gap-2">
            {sprint.map((pull) => (
              <li key={pull.number} className="flex flex-wrap items-baseline gap-x-3">
                <PullLink pull={pull} />
                <a href={pull.ticket.url} target="_blank" rel="noreferrer" className="text-sm text-muted-foreground hover:underline">
                  {pull.ticket.key} {pull.ticket.status}
                </a>
              </li>
            ))}
          </ul>
        </Part>
      )}
    </article>
  );
}

export { ShippingCard };
