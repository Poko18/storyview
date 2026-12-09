"use client";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { Progress } from "@ui-sdk/react/progress";
import { CircleAlertIcon, CircleCheckIcon, CircleDashedIcon, LoaderCircleIcon } from "lucide-react";

type Task = { label: string; note?: string; state: "done" | "active" | "todo" | "failed" };

const marks = {
  done: <CircleCheckIcon aria-hidden="true" className="size-5 shrink-0 text-mint" />,
  active: <LoaderCircleIcon aria-hidden="true" className="size-5 shrink-0 animate-spin text-lilac" />,
  todo: <CircleDashedIcon aria-hidden="true" className="size-5 shrink-0 text-ink-500" />,
  failed: <CircleAlertIcon aria-hidden="true" className="size-5 shrink-0 text-coral" />,
};

// One arc per task around a circle, filled for the ones that are done.
function Ring({ tasks }: { tasks: Task[] }) {
  const gap = tasks.length > 1 ? 6 : 0;
  const arc = 100 / tasks.length - gap;
  return (
    <svg aria-hidden="true" viewBox="0 0 36 36" className="size-11 shrink-0 -rotate-90 fill-none">
      {tasks.map((task, index) => (
        <circle
          key={index}
          cx="18"
          cy="18"
          r="15.9155"
          pathLength="100"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={`${arc} ${100 - arc}`}
          strokeDashoffset={-(index * (arc + gap) + gap / 2)}
          className={
            task.state === "done" ? "stroke-mint" : task.state === "active" ? "stroke-lilac" : "stroke-ink-700"
          }
        />
      ))}
    </svg>
  );
}

function Row({ task }: { task: Task }) {
  return (
    <li
      aria-current={task.state === "active" ? "step" : undefined}
      className={`flex gap-3 rounded-2xl px-3 py-2.5 ${task.state === "active" ? "bg-raised" : ""}`}
    >
      {marks[task.state]}
      <span className="flex min-w-0 flex-col">
        <span className={task.state === "todo" ? "text-muted-foreground" : ""}>{task.label}</span>
        {task.note && (
          <span className={`truncate text-sm ${task.state === "failed" ? "text-coral" : "text-subtle-foreground"}`}>
            {task.note}
          </span>
        )}
      </span>
    </li>
  );
}

// Steps of one job: how many are done, the ones still open on top, the finished ones folded below.
function Checklist({ title, tasks }: { title: string; tasks: Task[] }) {
  const done = tasks.filter((task) => task.state === "done");
  const open = tasks.filter((task) => task.state !== "done");
  return (
    <div className="flex flex-col gap-3">
      <Progress
        aria-label={title}
        value={done.length}
        max={tasks.length}
        className="flex items-center justify-between gap-4 px-3"
      >
        <span className="flex flex-col">
          <span className="font-medium">{title}</span>
          <span className="text-sm text-muted-foreground">
            {done.length} of {tasks.length} complete
          </span>
        </span>
        <Ring tasks={tasks} />
      </Progress>
      <ul className="flex flex-col">
        {open.map((task) => (
          <Row key={task.label} task={task} />
        ))}
      </ul>
      {done.length > 0 && (
        <Collapsible defaultOpen={open.length === 0} data-variant="plain">
          <CollapsibleTrigger>Completed ({done.length})</CollapsibleTrigger>
          <CollapsiblePanel>
            <ul className="flex flex-col">
              {done.map((task) => (
                <Row key={task.label} task={task} />
              ))}
            </ul>
          </CollapsiblePanel>
        </Collapsible>
      )}
    </div>
  );
}

export { Checklist };
export type { Task };
