"use client";

import { Button } from "@ui-sdk/react/button";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { Textarea } from "@ui-sdk/react/textarea";
import { ChevronsUpDownIcon, SparklesIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useEffectEvent, useState } from "react";
import { deleteWorktree, resumeSession, reviewStatus, startReview, startReviewTogether, stopReview } from "@/app/actions";
import { Checklist } from "@/components/dashboard/checklist";
import { AgentIcon, AgentMark } from "@/components/dashboard/swatch";
import { agents, defaultAgent, defaultModel, effortsOf, fitEffort, modelOf, pullPage, pullShort, type Target } from "@/lib/agents";
import { useAgents } from "@/components/dashboard/choices";

// A call to the app itself that got no answer: a restarted server, a new build, a dropped connection.
const lost = () => ({ error: "The app did not answer. Reload the page and try again." });

function Pick({
  label,
  value,
  options,
  icon,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  icon?: (option: string) => React.ReactNode;
  onChange: (next: string) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as string)} items={options}>
      <SelectTrigger aria-label={label} className="w-auto">
        <span className="text-muted-foreground">{label}</span>
        {icon?.(value)}
        <SelectValue />
        <ChevronsUpDownIcon aria-hidden="true" className="size-4 text-subtle-foreground" />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {icon ? (
              <span className="flex items-center gap-2">
                {icon(option)}
                {option}
              </span>
            ) : (
              option
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

type Status = Awaited<ReturnType<typeof reviewStatus>>;

// The agent session of a pull request, followed. `onChange` is called when the agent starts or stops working.
function useSession(pull: Target, running: boolean, onChange: (running: boolean) => void) {
  const [state, setState] = useState<Status | null>(null);
  // The handler of the latest render: it looks at what is on the page when the run ends, not when it began.
  const changed = useEffectEvent(onChange);
  useEffect(() => {
    let live = true;
    const read = async () => {
      // No answer, for example while the server restarts: the next round asks again.
      const next = await reviewStatus(pull).catch(() => null);
      if (!live || !next) return;
      // The same answer keeps the same object: a new one would draw the whole review again every 2 seconds.
      setState((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
      if (running !== next.running) changed(next.running);
    };
    void read();
    // Always: in an open session the agent starts work again when you type.
    const timer = setInterval(read, 2000);
    return () => {
      live = false;
      clearInterval(timer);
    };
    // The pull request of a page never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);
  return [state, setState] as const;
}

// Where the session stands, beside its terminal, and how to end it, open it again or clear it away.
function Run({ pull, state, onChange }: { pull: Target; state: Status | null; onChange: (next: Status) => void }) {
  const [error, setError] = useState("");
  const act = async (action: (pull: Target) => Promise<{ error: string } | void>) => {
    setError((await action(pull).catch(lost))?.error ?? "");
    const next = await reviewStatus(pull).catch(() => null);
    if (next) onChange(next);
  };
  return (
    <section
      aria-label="Agent session"
      aria-busy={Boolean(state?.running && !state?.asks)}
      className="flex flex-col gap-3 px-3 text-sm"
    >
      <p className="flex items-center gap-2 font-medium">
        <AgentMark
          state={
            state?.asks
              ? "asking"
              : state?.running
                ? "working"
                : state?.background.length
                  ? "background"
                  : state?.live
                    ? "waiting"
                    : state?.steps.length
                      ? "ended"
                      : "none"
          }
        />
        {state?.asks
          ? "Agent asks you a question"
          : state?.running
            ? "Agent at work"
            : state?.background.length
              ? `Agent waits on ${state.background.length === 1 ? "a background run" : `${state.background.length} background runs`}`
              : state?.live
                ? "Agent waits for you"
                : state?.steps.length
                  ? "Session ended"
                  : "No session yet"}
      </p>
      {state?.together?.length ? (
        <p className="text-muted-foreground">
          Shared with{" "}
          {state.together.map((name, index) => (
            <span key={name}>
              {index > 0 && ", "}
              <Link href={pullPage(name)} className="text-lilac hover:underline">
                {pullShort(name)}
              </Link>
            </span>
          ))}
        </p>
      ) : null}
      {state?.running && !state?.asks && (
        <Progress aria-label="Agent at work">
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        </Progress>
      )}
      {!state?.asks && state?.background.length ? (
        <div className="flex flex-col gap-1">
          <ul className="flex flex-col gap-1 text-muted-foreground">
            {state.background.map((run, index) => (
              <li key={index} className="truncate">
                {run}
              </li>
            ))}
          </ul>
          <p className="text-subtle-foreground">
            It goes on by itself when {state.background.length === 1 ? "it finishes" : "they finish"}.
          </p>
        </div>
      ) : null}
      {state && state.steps.length > 0 && <Checklist title={state.fix ? "Fixes" : "Review"} tasks={state.tasks} />}
      {state?.live && (
        <p className="text-subtle-foreground">
          This is {state.agent ?? "the agent"} itself. Type in the terminal to ask it more or to have it change{" "}
          {state.fix ? "its fixes" : "the review"}. It goes on when you leave this page.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {state?.live && <Button onClick={() => act(stopReview)}>End session</Button>}
        {state?.resumable && <Button onClick={() => act(resumeSession)}>Resume session</Button>}
        {!state?.live && state?.worktree && <Button onClick={() => act(deleteWorktree)}>Delete worktree</Button>}
      </div>
      {!state?.live && state?.worktree && (
        <p className="text-subtle-foreground">
          The session and its worktree stay until you delete the worktree, so you can resume it here.
        </p>
      )}
      {error && (
        <p role="alert" className="text-coral">
          {error}
        </p>
      )}
    </section>
  );
}

// What to run a review with, for one pull request or several at once. Each run shows in the Session
// view of its pull request.
function Start({
  pulls,
  again,
  ask,
  fix,
  reuse,
  onStarted,
}: {
  pulls: Target[];
  again?: boolean;
  // To address the feedback on the pull request instead of reviewing it.
  fix?: boolean;
  // The feedback goes to the session that reviewed the pull request.
  reuse?: boolean;
  // What the extra instructions start as.
  ask?: string;
  // `queued` when none started yet: each waits for an agent to be free. `together` when one shared session started.
  onStarted: (queued: boolean, together?: boolean) => void;
}) {
  const [agent, setAgent] = useState(defaultAgent);
  const catalog = useAgents();
  const [picked, setModel] = useState(defaultModel(agents, defaultAgent));
  const model = modelOf(catalog, agent, picked)?.[0] ?? picked;
  const [effort, setEffort] = useState("High");
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [extra, setExtra] = useState(ask ?? "");
  const [permissions, setPermissions] = useState("Auto");
  const [together, setTogether] = useState(true);
  const modes = fix ? ["Ask me", "Auto"] : ["Read only", "Auto"];
  const shared = pulls.length > 1 && !fix && together;
  const agentEfforts = effortsOf(catalog, agent, model);

  return (
    <section
      aria-label={fix ? "Address the feedback" : "Start a review"}
      className="flex flex-col gap-4 rounded-3xl border border-border bg-surface p-6"
    >
      <div className="flex flex-wrap items-center gap-3">
        <SparklesIcon aria-hidden="true" className="size-5 text-lilac" />
        <p className="mr-auto flex flex-col">
          <span className="font-medium">
            {fix
              ? "Address the feedback with an agent"
              : pulls.length > 1
                ? `Review ${pulls.length} pull requests with an agent`
                : again
                  ? "Review again"
                  : "Review with an agent"}
          </span>
          <span className="text-sm text-muted-foreground">
            {fix
              ? `${reuse ? "It goes on in the session that reviewed this pull request: it" : "It"} changes the code in a worktree of your local clone, commits each fix and drafts the replies. You push and post.`
              : shared
                ? `One agent reviews all ${pulls.length} pull requests together, checks how they fit, and writes each review to its own page. Nothing is sent to GitHub.`
                : "It reads the code in a worktree of your local clone, writes the story and suggests comments. Nothing is sent to GitHub."}
          </span>
        </p>
        {pulls.length > 1 && !fix && (
          <Pick
            label="Sessions"
            value={together ? "One session" : "Separate"}
            options={["One session", "Separate"]}
            onChange={(next) => setTogether(next === "One session")}
          />
        )}
        <Pick
          label="Agent"
          value={agent}
          options={Object.keys(catalog)}
          icon={(option) => <AgentIcon agent={option} className="size-4" />}
          onChange={(next) => {
            const nextModel = defaultModel(catalog, next);
            setAgent(next);
            setModel(nextModel);
            setEffort(fitEffort(catalog, next, nextModel, effort));
          }}
        />
        <Pick
          label="Model"
          value={model}
          options={Object.keys(catalog[agent])}
          onChange={(next) => {
            setModel(next);
            setEffort(fitEffort(catalog, agent, next, effort));
          }}
        />
        <Pick label="Permissions" value={permissions} options={modes} onChange={setPermissions} />
        <SegmentedControl aria-label="Effort" value={effort} onValueChange={(next) => setEffort(next ?? effort)}>
          <SegmentedControlIndicator />
          {agentEfforts.map((item) => (
            <SegmentedControlItem key={item} value={item}>
              {item}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <Button
          data-variant="primary"
          disabled={starting}
          onClick={async () => {
            setStarting(true);
            const choice = { agent, model, effort, extra, auto: permissions === "Auto", fix };
            if (shared) {
              const answer = await startReviewTogether(pulls, choice).catch(lost);
              setStarting(false);
              if (answer && "error" in answer) {
                setError(answer.error);
                return;
              }
              setError("");
              onStarted(Boolean(answer && "queued" in answer), true);
              return;
            }
            const answers = await Promise.all(pulls.map((pull) => startReview(pull, choice).catch(lost)));
            const problems = answers.flatMap((answer, at) =>
              answer && "error" in answer ? [`${pulls[at].repository} #${pulls[at].number}: ${answer.error}`] : [],
            );
            setStarting(false);
            setError(problems.join("\n"));
            // The ones that started are running, whatever happened to the others.
            const started = answers.filter((answer) => !answer || "queued" in answer);
            if (started.length) onStarted(started.every((answer) => answer && "queued" in answer), false);
          }}
        >
          {fix ? "Start" : "Start review"}
        </Button>
      </div>
      {permissions === "Auto" && (
        <p className="text-sm text-amber">
          In auto mode the agent can run programs, use ssh and reach the network, and {agent} decides on each command. A
          line hidden in the pull request can ask for the same, so use it for code from people you trust.
        </p>
      )}
      <Textarea
        rows={2}
        maxLength={4000}
        aria-label="Extra instructions for the agent"
        placeholder={
          fix
            ? "Extra instructions, if any. For example: only the nits, and leave the API question to me."
            : "Extra instructions for this review, if any. For example: focus on the migration, skip the tests."
        }
        value={extra}
        onChange={(event) => setExtra(event.target.value)}
      />
      {error && (
        <p role="alert" className="text-sm whitespace-pre-wrap text-coral">
          {error}
        </p>
      )}
    </section>
  );
}

export { Run, Start, lost, useSession };
