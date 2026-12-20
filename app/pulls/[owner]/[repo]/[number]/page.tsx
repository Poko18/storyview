import { Button } from "@ui-sdk/react/button";
import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Requests } from "@/components/dashboard/requests";
import { CommandPalette } from "@/components/dashboard/command-palette";
import { checks, verdicts } from "@/components/dashboard/data";
import { PullState } from "@/components/dashboard/pull-state";
import { RefreshButton } from "@/components/dashboard/refresh-button";
import { Shell } from "@/components/dashboard/shell";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Bone } from "@/components/dashboard/skeletons";
import { Swatch } from "@/components/dashboard/swatch";
import { Markdown } from "@/components/review/markdown";
import { Artifacts } from "@/components/review/artifacts";
import { Description, Details } from "@/components/review/details";
import { PinnedBar } from "@/components/review/pinned-bar";
import { Workspace } from "@/components/review/workspace";
import { explain, pull, token, viewer, type Owner } from "@/lib/github";
import { ranIn, running, status } from "@/lib/agent";
import { readyPull } from "@/lib/mine";
import { savedDraft, savedSent, savedReview } from "@/lib/review";

const GitHubIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 fill-current">
    <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
  </svg>
);

const VSCodeIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 fill-current">
    <path d="M23.15 2.587L18.21.21a1.494 1.494 0 0 0-1.705.29l-9.46 8.63-4.12-3.128a.999.999 0 0 0-1.276.057L.327 7.261A1 1 0 0 0 .326 8.74L3.899 12 .326 15.26a1 1 0 0 0 .001 1.479L1.65 17.94a.999.999 0 0 0 1.276.057l4.12-3.128 9.46 8.63a1.492 1.492 0 0 0 1.704.29l4.942-2.377A1.5 1.5 0 0 0 24 20.06V3.939a1.5 1.5 0 0 0-.85-1.352zm-5.146 14.861L10.826 12l7.178-5.448v10.896z" />
  </svg>
);

type Params = Promise<{ owner: string; repo: string; number: string }>;

const slash = (
  <li aria-hidden="true" className="text-ink-500">
    /
  </li>
);

function Person({ person, you }: { person: Owner; you?: boolean }) {
  return (
    <span className="flex items-center gap-2 text-foreground">
      <Avatar className="size-6">
        {person.avatar && <AvatarImage src={person.avatar} alt="" />}
        <AvatarFallback>{person.login[0].toUpperCase()}</AvatarFallback>
      </Avatar>
      {person.login}
      {you && <span className="text-muted-foreground">(you)</span>}
    </span>
  );
}

async function Crumbs({ params }: { params: Params }) {
  const { owner, repo, number } = await params;
  const home = `/?org=${encodeURIComponent(owner)}`;
  return (
    <>
      <li>
        <Link href={home} className="hover:text-foreground">
          {owner}
        </Link>
      </li>
      {slash}
      <li>
        <Link href={home} className="hover:text-foreground">
          Reviews
        </Link>
      </li>
      {slash}
      <li aria-current="page" className="text-foreground">
        <a
          href={`https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pull/${encodeURIComponent(number)}`}
          target="_blank"
          rel="noreferrer"
          title="Open on GitHub"
          className="hover:underline"
        >
          {repo} #{number}
        </a>
      </li>
    </>
  );
}

async function Detail({ params }: { params: Params }) {
  const { owner, repo, number } = await params;
  // The three values go into GitHub requests, so only the characters GitHub allows get through.
  if (!/^(?!\.+$)[\w.-]+$/.test(owner) || !/^(?!\.+$)[\w.-]+$/.test(repo) || !/^\d+$/.test(number)) notFound();

  await connection();
  const personal = token();
  const data = personal
    ? await pull(personal, owner, repo, Number(number)).catch(explain)
    : new Error("Run `gh auth login`, or set GITHUB_TOKEN, to load this pull request.");

  if (data === null) notFound();
  if (data instanceof Error) {
    return (
      <p role="alert" className="rounded-3xl border border-border bg-surface p-8 text-muted-foreground">
        {data.message}
      </p>
    );
  }

  const target = { owner, repository: repo, number: Number(number) };
  const review = savedReview(target);
  // A run that failed while you were away must still say so.
  const { error, queued } = await status(target);
  // The folder the agent checked out, to open in VS Code on this machine.
  const { place } = await ranIn(target);
  // Everyone asked or with a verdict, then the others who reviewed, each with their latest review.
  const known = new Set([data.author.login, ...data.reviewers.map((reviewer) => reviewer.login)]);
  const reviewers = [
    ...data.reviewers,
    ...data.reviews.toReversed().flatMap((entry) =>
      known.has(entry.author.login) ? [] : (known.add(entry.author.login), [{ ...entry.author, state: entry.state }]),
    ),
  ];
  const me = personal
    ? await viewer(personal)
        .then((self) => self.login)
        .catch(() => "")
    : "";

  return (
    <>
      <div className="flex flex-col gap-4">
        <h1 className="text-4xl font-medium tracking-tight">{data.title}</h1>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-muted-foreground">
          <Person person={data.author} you={me !== "" && me === data.author.login} />
          <span>opened {data.opened}</span>
          <span className="font-mono text-sm">
            {data.head} → {data.base}
          </span>
          <span className="flex items-center gap-2">
            <Swatch square className={verdicts[data.verdict].swatch} />
            {verdicts[data.verdict].label}
          </span>
          <span className="flex items-center gap-2">
            <Swatch className={checks[data.checks].swatch} />
            {checks[data.checks].label}
          </span>
          <span className="ml-auto">
            <RefreshButton />
          </span>
        </div>
      </div>
      <PinnedBar>
        <span className="flex shrink-0 items-center gap-2 rounded-full border border-border-strong px-3 py-1 text-sm">
          <Swatch square className={verdicts[data.verdict].swatch} />
          {verdicts[data.verdict].label}
        </span>
        <p title={data.title} className="min-w-0 truncate text-2xl font-medium tracking-tight">
          <span className="text-muted-foreground">#{number}</span> {data.title}
        </p>
        <span className="ml-auto flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
          <Swatch className={checks[data.checks].swatch} />
          {checks[data.checks].label}
        </span>
        <Button render={<a href={data.url} target="_blank" rel="noreferrer" />}>
          GitHub
          <ExternalLinkIcon aria-hidden="true" className="size-4" />
        </Button>
        <Requests />
      </PinnedBar>

      <div className="@container">
        <div className="grid gap-6 @6xl:grid-cols-3">
          <Description>{data.body.trim() ? <Markdown text={data.body} /> : "No description."}</Description>
          <Details
            pull={{ owner, repository: repo, number: Number(number) }}
            me={me}
            author={data.author.login}
            reviewers={reviewers}
            assignees={data.assignees}
            labels={data.labels}
            allLabels={data.allLabels}
            people={data.people}
          >
            {/* Without a checkout here, the address GitHub goes to when you press the dot key on a pull request. */}
            <Button
              aria-label={place ? "Open the checkout in VS Code" : "Open in VS Code on the web"}
              title={place ? "Open the checkout in VS Code" : "Open in VS Code on the web"}
              data-icon
              render={
                place ? (
                  <a href={`vscode://file${encodeURI(place)}`} />
                ) : (
                  <a href={data.url.replace("//github.com/", "//github.dev/")} target="_blank" rel="noreferrer" />
                )
              }
            >
              <VSCodeIcon />
            </Button>
            <Button
              aria-label="Open on GitHub"
              title="Open on GitHub"
              data-icon
              render={<a href={data.url} target="_blank" rel="noreferrer" />}
            >
              <GitHubIcon />
            </Button>
            {me && data.author.login === me && !["merged", "closed"].includes(data.verdict) && (
              <PullState
                pulls={[{ owner, repository: repo, number: Number(number), draft: data.verdict === "draft" }]}
                merge={
                  readyPull(data) ? data.sha : undefined
                }
              />
            )}
          </Details>
        </div>
      </div>

      {/* Its own boundary: the files do not wait for the artifacts. */}
      <Suspense fallback={null}>
        <Artifacts owner={owner} repository={repo} number={Number(number)} />
      </Suspense>

      <Workspace
        heading={
          <h2 id="files-title" className="flex items-baseline gap-3 text-2xl font-medium">
            {data.changedFiles} changed files
            <span className="text-base text-positive tabular-nums">+{data.additions}</span>
            <span className="text-base text-coral tabular-nums">−{data.deletions}</span>
          </h2>
        }
        key={review?.createdAt}
        pull={{ owner, repository: repo, number: Number(number) }}
        files={data.files}
        review={review}
        commit={data.commit}
        sha={data.sha}
        sent={savedSent(target)}
        draft={savedDraft(target)}
        running={running({ owner, repository: repo, number: Number(number) })}
        trouble={error ?? null}
        queued={queued}
        own={me !== "" && me === data.author.login}
        feedback={{
          reviews: data.reviews,
          threads: data.threads,
          comments: data.comments,
          commits: data.commits,
          events: data.events,
          done: data.verdict === "merged" || data.verdict === "closed",
        }}
      />
      {data.changedFiles > data.files.length && (
        <p className="text-muted-foreground">The first {data.files.length} files are shown. See the rest on GitHub.</p>
      )}
    </>
  );
}

export default function PullRequestPage({ params }: { params: Params }) {
  return (
    <Shell sidebar={<Sidebar />}>
      <header className="flex items-center justify-between">
        <nav aria-label="Breadcrumb">
          <ol className="flex h-11 items-center gap-3 rounded-full border border-border px-5 text-muted-foreground">
            <Suspense fallback={<li>Reviews</li>}>
              <Crumbs params={params} />
            </Suspense>
          </ol>
        </nav>
        <div className="flex items-center gap-3">
          <CommandPalette />
          <Requests />
        </div>
      </header>
      <Suspense
        fallback={
          <div role="status" aria-label="Loading pull request" className="flex flex-col gap-6">
            <Bone className="h-10 w-2/3" />
            <Bone className="h-6 w-1/2" />
            <Bone className="h-96 w-full" />
          </div>
        }
      >
        <Detail params={params} />
      </Suspense>
    </Shell>
  );
}
