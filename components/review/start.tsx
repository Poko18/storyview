"use client";

import { Button } from "@ui-sdk/react/button";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { Textarea } from "@ui-sdk/react/textarea";
import { ChevronsUpDownIcon, SparklesIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { askAgent, deleteWorktree, reviewStatus, startReview, stopReview } from "@/app/actions";
import { agents, efforts, type Target } from "@/lib/agents";

// A call to the app itself that got no answer: a restarted server, a new build, a dropped connection.
const lost = () => ({ error: "The app did not answer. Reload the page and try again." });

function Pick({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (next: string) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as string)} items={options}>
      <SelectTrigger aria-label={label} className="w-auto">
        <span className="text-muted-foreground">{label}</span>
        <SelectValue />
        <ChevronsUpDownIcon aria-hidden="true" className="size-4 text-subtle-foreground" />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

type Status = Awaited<ReturnType<typeof reviewStatus>>;

function Session({
  pull,
  running,
  state,
  onChange,
}: {
  pull: Target;
  running: boolean;
  state: Status | null;
  onChange: (next: Status) => void;
}) {
  const [error, setError] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const count = state?.steps.length ?? 0;
  useEffect(() => {
    // The list scrolls, not the page: you may be reading the diff while the agent works.
    if (running && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [count, running]);

  const failed = error || state?.steps.findLast((step) => step.kind === "error")?.text;
  return (
    <div className="flex flex-col gap-3">
      {running && (
        <Progress aria-label="Review in progress">
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        </Progress>
      )}
      <ol ref={list} aria-label="Session log" data-slot="terminal">
        {state?.steps.length === 0 && <li data-kind="note">No session yet.</li>}
        {state?.steps.map((step, index) => (
          <li key={index} data-kind={step.kind}>
            {step.text}
          </li>
        ))}
        {running && <li data-kind="cursor" aria-hidden="true" />}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        {running && <Button onClick={() => stopReview(pull).catch(() => setError(lost().error))}>Stop</Button>}
        {!running && state?.worktree && (
          <Button
            onClick={async () => {
              setError((await deleteWorktree(pull).catch(lost))?.error ?? "");
              const next = await reviewStatus(pull).catch(() => null);
              if (next) onChange(next);
            }}
          >
            Delete worktree
          </Button>
        )}
        {!running && state?.worktree && (
          <span className="text-sm text-muted-foreground">
            The session and its worktree stay until you delete the worktree, so you can ask more below or resume it in
            your own terminal with the line above.
          </span>
        )}
      </div>
      {failed && !running && (
        <p role="alert" className="text-sm text-coral">
          {failed}
        </p>
      )}
    </div>
  );
}

function Start({
  pull,
  again,
  running,
  onRunning,
}: {
  pull: Target;
  again: boolean;
  running: boolean;
  onRunning: (next: boolean) => void;
}) {
  const [agent, setAgent] = useState("Claude Code");
  const [model, setModel] = useState(Object.keys(agents[agent])[0]);
  const [effort, setEffort] = useState("High");
  const [error, setError] = useState("");
  // Open from the start: after a review, the session is where its questions are asked.
  const [log, setLog] = useState(true);
  const [question, setQuestion] = useState("");
  const [starting, setStarting] = useState(false);
  const [extra, setExtra] = useState("");
  // Read only again on every pull request: what the agent may do is decided per review.
  const [permissions, setPermissions] = useState("Read only");
  const [state, setState] = useState<Status | null>(null);

  // The handler of the latest render: it looks at what is on the page when the run ends, not when it began.
  const ended = useEffectEvent(() => onRunning(false));
  // Follows the run whether or not the log is open, so a hidden log still notices the end.
  useEffect(() => {
    if (!running && !log) return;
    let live = true;
    const read = async () => {
      // No answer, for example while the server restarts: the next round asks again.
      const next = await reviewStatus(pull).catch(() => null);
      if (!live || !next) return;
      setState(next);
      if (running && !next.running) {
        // A run that failed must say so, also when the log was hidden.
        if (next.steps.at(-1)?.kind === "error") setLog(true);
        ended();
      }
    };
    void read();
    const timer = running ? setInterval(read, 2000) : undefined;
    return () => {
      live = false;
      clearInterval(timer);
    };
    // The pull request of a page never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, log]);

  return (
    <section
      aria-label="Start a review"
      aria-busy={running}
      className="flex flex-col gap-4 rounded-3xl border border-border bg-surface p-6"
    >
      <div className="flex flex-wrap items-center gap-3">
        <SparklesIcon aria-hidden="true" className="size-5 text-lilac" />
        <p className="mr-auto flex flex-col">
          <span className="font-medium">
            {running ? "Agent at work" : again ? "Review again" : "Review with an agent"}
          </span>
          <span className="text-sm text-muted-foreground">
            {running
              ? "The agent works in the background. You can leave this page and come back."
              : "It reads the code in a worktree of your local clone, writes the story and suggests comments. Nothing is sent to GitHub."}
          </span>
        </p>
        {!running && (
          <>
            <Pick
              label="Agent"
              value={agent}
              options={Object.keys(agents)}
              onChange={(next) => {
                setAgent(next);
                setModel(Object.keys(agents[next])[0]);
              }}
            />
            <Pick label="Model" value={model} options={Object.keys(agents[agent])} onChange={setModel} />
            <Pick label="Permissions" value={permissions} options={["Read only", "Auto"]} onChange={setPermissions} />
            <SegmentedControl aria-label="Effort" value={effort} onValueChange={(next) => setEffort(next ?? effort)}>
              <SegmentedControlIndicator />
              {efforts.map((item) => (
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
                const problem =
                  (await startReview(pull, { agent, model, effort, extra, auto: permissions === "Auto" }).catch(lost))
                    ?.error ?? "";
                setStarting(false);
                setError(problem);
                // A run that did not start has not ended either.
                if (problem) return;
                setLog(true);
                onRunning(true);
              }}
            >
              Start review
            </Button>
          </>
        )}
        <Button data-variant="quiet" aria-expanded={log} onClick={() => setLog(!log)}>
          {log ? "Hide session" : "Show session"}
        </Button>
      </div>
      {!running && permissions === "Auto" && (
        <p className="text-sm text-amber">
          In auto mode the agent can run programs, use ssh and reach the network, and Claude Code decides on each
          command. A line hidden in the pull request can ask for the same, so use it for code from people you trust.
        </p>
      )}
      {!running && (
        <Textarea
          rows={2}
          maxLength={4000}
          aria-label="Extra instructions for the agent"
          placeholder="Extra instructions for this review, if any. For example: focus on the migration, skip the tests."
          value={extra}
          onChange={(event) => setExtra(event.target.value)}
        />
      )}
      {log && <Session pull={pull} running={running} state={state} onChange={setState} />}
      {log && !running && state?.open && (
        <form
          className="flex flex-col items-start gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const problem = (await askAgent(pull, question).catch(lost))?.error ?? "";
            setError(problem);
            if (problem) return;
            setQuestion("");
            onRunning(true);
          }}
        >
          <Textarea
            rows={2}
            maxLength={4000}
            aria-label="Question for the agent"
            placeholder="Ask the agent of this review something more. It still knows what it read and ran."
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
          />
          <Button type="submit" disabled={!question.trim()}>
            Ask
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-coral">
          {error}
        </p>
      )}
    </section>
  );
}

export { Start, lost };
