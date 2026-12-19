"use client";

import { Button } from "@ui-sdk/react/button";
import { Checkbox, CheckboxGroup, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Textarea } from "@ui-sdk/react/textarea";
import { PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { dropRule, keepRule } from "@/app/actions";
import { defaultAgent, defaultModel } from "@/lib/agents";
import { happenings, usual, type Happening } from "@/lib/happenings";
import type { Channel, Rule } from "@/lib/rules";
import { Choices, agentRows } from "./choices";
import { Picker, type Option } from "./picker";

type Form = Omit<Rule, "id"> & { id?: number };
const blank: Form = {
  name: "",
  on: true,
  repositories: [],
  authors: [],
  requested: false,
  instructions: "",
  start: false,
  agent: defaultAgent,
  model: defaultModel(defaultAgent),
  effort: "High",
  auto: false,
  notify: [],
  events: [],
};
// A new rule for your own pull requests starts from what you hear without one.
const blankMine: Form = { ...blank, kind: "mine", events: usual, notify: ["app", "mac"] };

const where: Record<Channel, string> = { app: "in the app", mac: "on macOS" };
const happening: Record<Happening, string> = {
  approved: "someone approves",
  changes: "someone asks for changes",
  commented: "someone comments",
  ready: "it is ready to merge",
  failing: "its checks fail",
  conflict: "it gets a merge conflict",
};

const does = (rule: Form) =>
  rule.kind === "mine"
    ? rule.events.length && rule.notify.length
      ? `Notifies you ${rule.notify.map((channel) => where[channel]).join(" and ")} when ` +
        rule.events.map((event) => happening[event]).join(", ")
      : "Keeps quiet about them"
    : [
    rule.instructions &&
      (rule.requested ? "Adds instructions when your review is requested" : "Adds instructions to every review"),
    rule.start &&
      `Starts a review when yours is requested: ${rule.agent && rule.agent !== defaultAgent ? `${rule.agent}, ` : ""}${rule.model}, ${rule.effort.toLowerCase()} effort, ${rule.auto ? "auto permissions" : "read only"}`,
        rule.notify.length > 0 && `Notifies you ${rule.notify.map((channel) => where[channel]).join(" and ")}`,
      ]
        .filter(Boolean)
        .join(". ");

// Standing instructions, automatic reviews and notifications. Each can be switched off without losing it.
function Rules({ rules, repositories, people }: { rules: Rule[]; repositories: Option[]; people: Option[] }) {
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<Form>) => setForm((now) => now && { ...now, ...change });

  const save = async (rule: Form) => {
    setBusy(true);
    const failed = await keepRule(rule).catch(() => ({ error: "The app did not answer." }));
    setBusy(false);
    setProblem(failed?.error ?? "");
    if (!failed?.error) router.refresh();
    return !failed?.error;
  };

  const row = (rule: Rule) => (
    <li key={rule.id} className="flex items-center gap-6 px-8 py-5">
      <Switch
        aria-label={`${rule.name} is on`}
        checked={rule.on}
        disabled={busy}
        onCheckedChange={(on) => void save({ ...rule, on })}
      >
        <SwitchThumb />
      </Switch>
      <div className={`flex min-w-0 flex-1 flex-col gap-1 ${rule.on ? "" : "opacity-50"}`}>
        <p className="flex flex-wrap items-baseline gap-x-3">
          <span className="font-medium">{rule.name}</span>
          <span className="text-sm text-muted-foreground">
            {rule.kind === "mine" && "Your pull requests in "}
            {rule.repositories.join(", ") || "every repository"}
            {rule.authors.length > 0 && `, by ${rule.authors.join(", ")}`}
          </span>
        </p>
        <p className="text-sm text-muted-foreground">{does(rule)}</p>
        {rule.instructions && (
          <p className="line-clamp-2 text-sm whitespace-pre-wrap text-subtle-foreground">{rule.instructions}</p>
        )}
      </div>
      <Button
        onClick={() => {
          setProblem("");
          setForm(rule);
        }}
      >
        Edit
      </Button>
      <Button
        data-variant="quiet"
        disabled={busy}
        aria-label={`Delete ${rule.name}`}
        onClick={async () => {
          await dropRule(rule.id).catch(() => {});
          router.refresh();
        }}
      >
        Delete
      </Button>
    </li>
  );

  return (
    <>
      <section aria-label="Automations" className="shrink-0 overflow-hidden rounded-3xl border border-border bg-surface">
        <div className="flex items-center justify-between gap-4 px-8 py-6">
          <div className="flex flex-col gap-1">
            <h2 className="font-medium">Your automations</h2>
            <p className="text-muted-foreground">
              Each tells the agent what to always do, starts reviews for you, or tells you when something happens.
              {rules.length > 0 && ` ${rules.filter((rule) => rule.on).length} of ${rules.length} on.`}
            </p>
          </div>
          <Button
            data-variant="primary"
            onClick={() => {
              setProblem("");
              setForm(blank);
            }}
          >
            <PlusIcon aria-hidden="true" className="size-4" />
            New automation
          </Button>
        </div>
        <ul className="divide-y divide-border border-t border-border empty:hidden">{rules.map(row)}</ul>
      </section>
      {problem && !form && (
        <p role="alert" className="text-sm text-coral">
          {problem}
        </p>
      )}
      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogBackdrop />
        <DialogContent data-variant="form">
          <DialogTitle>{form?.id === undefined ? "New automation" : "Edit automation"}</DialogTitle>
          {form && (
            <form
              className="flex flex-col gap-5"
              onSubmit={async (event) => {
                event.preventDefault();
                if (await save(form)) setForm(null);
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>For</span>
                <SegmentedControl
                  aria-label="For"
                  value={form.kind ?? "requests"}
                  onValueChange={(next) =>
                    next && setForm({ ...(next === "mine" ? blankMine : blank), id: form.id, name: form.name })
                  }
                >
                  <SegmentedControlIndicator />
                  <SegmentedControlItem value="requests">Pull requests I review</SegmentedControlItem>
                  <SegmentedControlItem value="mine">My pull requests</SegmentedControlItem>
                </SegmentedControl>
              </div>
              <Field>
                <FieldLabel>Name</FieldLabel>
                <Input
                  required
                  maxLength={100}
                  value={form.name}
                  onChange={(event) => set({ name: event.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>Repositories</FieldLabel>
                <Picker
                  label="Repositories"
                  placeholder="Every repository"
                  options={repositories}
                  value={form.repositories}
                  onChange={(next) => set({ repositories: next })}
                />
              </Field>
              {form.kind === "mine" ? (
                <>
                  <Field>
                    <FieldLabel>Tell me when</FieldLabel>
                    <CheckboxGroup
                      aria-label="Tell me when"
                      value={form.events}
                      onValueChange={(next) => set({ events: next as Happening[] })}
                      className="grid gap-3 rounded-2xl border border-border p-4 sm:grid-cols-2"
                    >
                      {happenings.map((event) => (
                        <label key={event} className="flex items-center gap-2">
                          <Checkbox value={event}>
                            <CheckboxIndicator />
                          </Checkbox>
                          {happening[event][0].toUpperCase() + happening[event].slice(1)}
                        </label>
                      ))}
                    </CheckboxGroup>
                    <FieldDescription>
                      Checked once a minute. While no rule like this is on, you hear about reviews and when a pull
                      request is ready to merge. Leave everything unticked to hear nothing. Ready to merge needs
                      passing checks, so repositories without any checks are never ready.
                    </FieldDescription>
                  </Field>
                  <Field>
                    <FieldLabel>Where</FieldLabel>
                    <CheckboxGroup
                      aria-label="Where to notify you"
                      value={form.notify}
                      onValueChange={(next) => set({ notify: next as Channel[] })}
                      className="flex flex-wrap gap-6 rounded-2xl border border-border p-4"
                    >
                      {(["app", "mac"] as const).map((channel) => (
                        <label key={channel} className="flex items-center gap-2">
                          <Checkbox value={channel}>
                            <CheckboxIndicator />
                          </Checkbox>
                          {channel === "app" ? "In the app (bell and browser)" : "macOS notification"}
                        </label>
                      ))}
                    </CheckboxGroup>
                  </Field>
                </>
              ) : (
                <>
                  <Field>
                    <FieldLabel>Authors</FieldLabel>
                    <Picker
                      label="Authors"
                      placeholder="Anyone"
                      options={people}
                      value={form.authors}
                      onChange={(next) => set({ authors: next })}
                    />
                    <FieldDescription>Only pull requests these people opened.</FieldDescription>
                  </Field>
                  <Field>
                    <FieldLabel>Instructions for the agent</FieldLabel>
                    <Textarea
                      rows={4}
                      maxLength={4000}
                      placeholder="For example: run the tests of the files that changed, and ignore generated code."
                      value={form.instructions}
                      onChange={(event) => set({ instructions: event.target.value })}
                    />
                  </Field>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="flex flex-col">
                      Use the instructions
                      <span className="text-sm text-muted-foreground">
                        {form.requested
                          ? "Only in reviews of pull requests that wait for your review."
                          : "In every review of a matching pull request."}
                      </span>
                    </span>
                    <SegmentedControl
                      aria-label="Use the instructions"
                      value={form.requested ? "requested" : "always"}
                      onValueChange={(next) => next && set({ requested: next === "requested" })}
                    >
                      <SegmentedControlIndicator />
                      <SegmentedControlItem value="always">Every review</SegmentedControlItem>
                      <SegmentedControlItem value="requested">When my review is requested</SegmentedControlItem>
                    </SegmentedControl>
                  </div>
                  <label className="flex items-center justify-between gap-4">
                    <span className="flex flex-col">
                      Start a review when my review is requested
                      <span className="text-sm text-muted-foreground">
                        The story is ready when you open the pull request. Nothing is sent to GitHub.
                      </span>
                    </span>
                    <Switch checked={form.start} onCheckedChange={(start) => set({ start })}>
                      <SwitchThumb />
                    </Switch>
                  </label>
                  {form.start && (
                    <div className="flex flex-col gap-4 rounded-2xl border border-border p-4">
                      <Choices
                        rows={[
                          ...agentRows(form, set),
                          [
                            "Permissions",
                            ["Read only", "Auto"],
                            form.auto ? "Auto" : "Read only",
                            (value) => set({ auto: value === "Auto" }),
                          ],
                        ]}
                      />
                      {form.auto && (
                        <p className="text-sm text-amber">
                          In auto mode the agent can run programs, use ssh and reach the network, on code nobody has
                          looked at yet. A line hidden in the pull request can ask for the same, so keep this to
                          repositories where you trust every author.
                        </p>
                      )}
                    </div>
                  )}
                  <label className="flex items-center justify-between gap-4">
                    <span className="flex flex-col">
                      Notify me
                      <span className="text-sm text-muted-foreground">
                        When a matching pull request asks for your review, when the agent&apos;s review of it is ready,
                        and when the agent is stuck on a question for you. Requests a rule does not notify about only
                        show in the bell.
                      </span>
                    </span>
                    <Switch
                      checked={form.notify.length > 0}
                      onCheckedChange={(on) => set({ notify: on ? ["app", "mac"] : [] })}
                    >
                      <SwitchThumb />
                    </Switch>
                  </label>
                  {form.notify.length > 0 && (
                    <CheckboxGroup
                      aria-label="Where to notify you"
                      value={form.notify}
                      onValueChange={(next) => set({ notify: next as Channel[] })}
                      className="flex flex-wrap gap-6 rounded-2xl border border-border p-4"
                    >
                      {(["app", "mac"] as const).map((channel) => (
                        <label key={channel} className="flex items-center gap-2">
                          <Checkbox value={channel}>
                            <CheckboxIndicator />
                          </Checkbox>
                          {channel === "app" ? "In the app (bell and browser)" : "macOS notification"}
                        </label>
                      ))}
                    </CheckboxGroup>
                  )}
                </>
              )}
              {problem && (
                <p role="alert" className="text-sm text-coral">
                  {problem}
                </p>
              )}
              <p className="flex justify-end gap-3">
                <Button type="button" onClick={() => setForm(null)}>
                  Cancel
                </Button>
                <Button type="submit" data-variant="primary" disabled={busy}>
                  Save rule
                </Button>
              </p>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export { Rules };
