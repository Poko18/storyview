"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Button } from "@ui-sdk/react/button";
import { Menu, MenuCheckboxItem, MenuContent, MenuItemIndicator, MenuTrigger } from "@ui-sdk/react/menu";
import { CheckIcon, RefreshCwIcon, SettingsIcon } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { changePull } from "@/app/actions";
import { lost } from "./start";
import { Swatch } from "@/components/dashboard/swatch";
import type { Target } from "@/lib/agents";
import type { Owner, Reviewer } from "@/lib/github";

type Kind = "reviewer" | "label" | "assignee";

const states: Record<string, { label: string; swatch: string }> = {
  PENDING: { label: "Review requested", swatch: "bg-amber" },
  APPROVED: { label: "Approved", swatch: "bg-mint" },
  CHANGES_REQUESTED: { label: "Requested changes", swatch: "bg-coral" },
  COMMENTED: { label: "Commented", swatch: "bg-lilac" },
  DISMISSED: { label: "Review dismissed", swatch: "bg-ink-500" },
};

function Face({ person }: { person: Owner }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar className="size-6">
        {person.avatar && <AvatarImage src={person.avatar} alt="" />}
        <AvatarFallback>{person.login[0].toUpperCase()}</AvatarFallback>
      </Avatar>
      <span className="truncate">{person.login}</span>
    </span>
  );
}

function Group({
  title,
  options,
  picked,
  onToggle,
  children,
}: {
  title: string;
  options: string[];
  picked: string[];
  onToggle: (value: string, on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-3 border-b border-border pb-5 last:border-0 last:pb-0">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-medium tracking-widest text-subtle-foreground uppercase">{title}</h2>
        <Menu>
          <MenuTrigger aria-label={`Change ${title.toLowerCase()}`} data-variant="quiet">
            <SettingsIcon aria-hidden="true" className="size-4" />
          </MenuTrigger>
          <MenuContent>
            {options.length === 0 && <p className="px-3 py-2 text-muted-foreground">Nothing to pick.</p>}
            {options.map((option) => (
              <MenuCheckboxItem
                key={option}
                value={option}
                checked={picked.includes(option)}
                onCheckedChange={(on) => onToggle(option, on)}
              >
                <MenuItemIndicator keepMounted>
                  <CheckIcon aria-hidden="true" />
                </MenuItemIndicator>
                {option}
              </MenuCheckboxItem>
            ))}
          </MenuContent>
        </Menu>
      </div>
      {children}
    </section>
  );
}

function Details({
  pull,
  me,
  author,
  reviewers,
  assignees,
  labels,
  allLabels,
  people,
  children,
}: {
  pull: Target;
  me: string;
  author: string;
  reviewers: Reviewer[];
  assignees: Owner[];
  labels: string[];
  allLabels: string[];
  people: Owner[];
  children: ReactNode;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const change = (kind: Kind, value: string, on: boolean) =>
    start(async () => setError((await changePull(pull, kind, value, on).catch(lost))?.error ?? ""));
  const logins = people.map((person) => person.login);
  const none = <p className="text-muted-foreground">None yet</p>;

  return (
    <aside
      aria-label="Pull request details"
      aria-busy={pending}
      className="flex flex-col gap-5 self-start rounded-3xl border border-border bg-surface p-6 aria-busy:opacity-60"
    >
      <Group
        title="Reviewers"
        // GitHub does not let the author review their own pull request.
        options={logins.filter((login) => login !== author)}
        picked={reviewers.filter((reviewer) => reviewer.state === "PENDING").map((reviewer) => reviewer.login)}
        onToggle={(value, on) => change("reviewer", value, on)}
      >
        {reviewers.length === 0 && none}
        <ul className="flex flex-col gap-2">
          {reviewers.map((reviewer) => (
            <li key={reviewer.login} className="flex items-center justify-between gap-3">
              <Face person={reviewer} />
              <span className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
                {reviewer.state !== "PENDING" && (
                  <Button
                    data-variant="quiet"
                    aria-label={`Ask ${reviewer.login} to review again`}
                    onClick={() => change("reviewer", reviewer.login, true)}
                  >
                    <RefreshCwIcon aria-hidden="true" className="size-4" />
                  </Button>
                )}
                <Swatch className={states[reviewer.state]?.swatch ?? "bg-ink-500"} />
                {states[reviewer.state]?.label ?? reviewer.state.toLowerCase()}
              </span>
            </li>
          ))}
        </ul>
      </Group>
      <Group
        title="Assignees"
        options={logins}
        picked={assignees.map((person) => person.login)}
        onToggle={(value, on) => change("assignee", value, on)}
      >
        {assignees.length === 0 && (
          <p className="flex items-center gap-1 text-muted-foreground">
            No one
            {me && (
              <Button data-variant="quiet" onClick={() => change("assignee", me, true)}>
                Assign yourself
              </Button>
            )}
          </p>
        )}
        <ul className="flex flex-col gap-2">
          {assignees.map((person) => (
            <li key={person.login}>
              <Face person={person} />
            </li>
          ))}
        </ul>
      </Group>
      <Group title="Labels" options={allLabels} picked={labels} onToggle={(value, on) => change("label", value, on)}>
        {labels.length === 0 && none}
        <ul className="flex flex-wrap gap-2">
          {labels.map((label) => (
            <li key={label} className="rounded-full border border-border-strong px-3 py-0.5 text-sm">
              {label}
            </li>
          ))}
        </ul>
      </Group>
      {error && (
        <p role="alert" className="text-sm text-coral">
          {error}
        </p>
      )}
      <section aria-label="Actions" data-slot="actions" className="flex items-center gap-2 whitespace-nowrap">
        {children}
      </section>
    </aside>
  );
}

function Description({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <section
      aria-label="Description"
      className="relative flex min-h-64 flex-col rounded-3xl border border-border bg-surface @6xl:col-span-2"
    >
      <div
        className={
          open
            ? "p-8 pb-16 text-muted-foreground"
            : "absolute inset-0 overflow-hidden mask-b-from-60% p-8 text-muted-foreground"
        }
      >
        {children}
      </div>
      <div className="absolute inset-x-0 bottom-3 flex justify-center">
        <Button aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show less" : "Show full description"}
        </Button>
      </div>
    </section>
  );
}

export { Description, Details };
