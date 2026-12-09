"use client";

import { Button } from "@ui-sdk/react/button";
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
import { agents, efforts } from "@/lib/agents";
import { presets } from "@/lib/presets";
import type { Rule } from "@/lib/rules";
import { Choices } from "./choices";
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
  model: "Opus 5.5",
  effort: "High",
  auto: false,
};

const does = (rule: Form) =>
  [
    rule.instructions &&
      (rule.requested ? "Adds instructions when your review is requested" : "Adds instructions to every review"),
    rule.start &&
      `Starts a review when yours is requested: ${rule.model}, ${rule.effort.toLowerCase()} effort, ${rule.auto ? "auto permissions" : "read only"}`,
  ]
    .filter(Boolean)
    .join(". ");

// Standing instructions and automatic reviews: the ready-made ones, then your own. Each can be switched off
// without losing it.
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

  const own = rules.filter((rule) => !presets.some((preset) => preset.id === rule.preset));
  // A stored rule has an id. A ready-made one that was never switched on does not, and is stored by its switch.
  const row = (rule: Form, about?: string) => (
    <li key={rule.preset ?? rule.id} className="flex items-center gap-6 px-8 py-5">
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
            {rule.repositories.join(", ") || "every repository"}
            {rule.authors.length > 0 && `, by ${rule.authors.join(", ")}`}
          </span>
        </p>
        <p className="text-sm text-muted-foreground">{about ?? does(rule)}</p>
        {rule.instructions && !about && (
          <p className="line-clamp-2 text-sm whitespace-pre-wrap text-subtle-foreground">{rule.instructions}</p>
        )}
      </div>
      {rule.id !== undefined && (
        <>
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
            aria-label={`${about ? "Reset" : "Delete"} ${rule.name}`}
            onClick={async () => {
              await dropRule(rule.id!).catch(() => {});
              router.refresh();
            }}
          >
            {about ? "Reset" : "Delete"}
          </Button>
        </>
      )}
    </li>
  );

  return (
    <>
      <section
        aria-label="Ready-made rules"
        className="shrink-0 overflow-hidden rounded-3xl border border-border bg-surface"
      >
        <div className="flex flex-col gap-1 px-8 py-6">
          <h2 className="font-medium">Ready-made</h2>
          <p className="text-muted-foreground">Switch one on to use it. After that you can edit it like your own.</p>
        </div>
        <ul className="divide-y divide-border border-t border-border">
          {presets.map((preset) =>
            row(
              rules.find((rule) => rule.preset === preset.id) ?? {
                ...blank,
                ...preset.rule,
                name: preset.name,
                preset: preset.id,
                on: false,
              },
              preset.about,
            ),
          )}
        </ul>
      </section>
      <section aria-label="Rules" className="shrink-0 overflow-hidden rounded-3xl border border-border bg-surface">
        <div className="flex items-center justify-between gap-4 px-8 py-6">
          <div className="flex flex-col gap-1">
            <h2 className="font-medium">Custom</h2>
            <p className="text-muted-foreground">
              Rules you wrote. Each tells the agent what to always do, or starts reviews for you.
              {own.length > 0 && ` ${own.filter((rule) => rule.on).length} of ${own.length} on.`}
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
            New rule
          </Button>
        </div>
        <ul className="divide-y divide-border border-t border-border empty:hidden">{own.map((rule) => row(rule))}</ul>
      </section>
      {problem && !form && (
        <p role="alert" className="text-sm text-coral">
          {problem}
        </p>
      )}
      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogBackdrop />
        <DialogContent data-variant="form">
          <DialogTitle>{form?.id === undefined ? "New rule" : "Edit rule"}</DialogTitle>
          {form && (
            <form
              className="flex flex-col gap-5"
              onSubmit={async (event) => {
                event.preventDefault();
                if (await save(form)) setForm(null);
              }}
            >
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
                      ["Model", Object.keys(agents["Claude Code"]), form.model, (model) => set({ model })],
                      ["Effort", efforts, form.effort, (effort) => set({ effort })],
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
                      In auto mode the agent can run programs, use ssh and reach the network, on code nobody has looked
                      at yet. A line hidden in the pull request can ask for the same, so keep this to repositories where
                      you trust every author.
                    </p>
                  )}
                </div>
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
