"use client";

import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { useState } from "react";
import { dropMarker, keepMarker } from "@/app/actions";
import type { Marker } from "@/lib/markers";
import { titleMatches } from "@/lib/match";
import { ConfigDialog, ConfigRow, ConfigSection, useConfig } from "./config-list";
import { Picker, type Option } from "./picker";

type Form = Omit<Marker, "id"> & { id?: number };
const blank: Form = { name: "", repositories: [], match: "contains", pattern: "", label: "", keepOut: false };
const kinds: Record<Marker["match"], string> = { starts: "Starts with", contains: "Contains", regex: "Regex" };

// Whether a title you type matches the marker as it is in the form.
function tried(form: Form, title: string) {
  if (!title || !form.pattern) return "";
  try {
    return titleMatches(form, title) ? "Matches." : "No match.";
  } catch {
    return "The regex does not compile.";
  }
}

// Labels for pull requests by their title, such as "staging image" for a title with "DONT MERGE".
function Markers({ markers, repositories }: { markers: Marker[]; repositories: Option[] }) {
  const { form, set, open, close, save, drop, problem, busy } = useConfig<Form>(keepMarker);
  const [title, setTitle] = useState("");

  return (
    <>
      <ConfigSection
        label="Title markers"
        note="Each labels the pull requests whose title matches, and can keep them out of Needs review."
        add="New marker"
        onAdd={() => open(blank)}
      >
        {markers.map((marker) => (
          <ConfigRow
            key={marker.id}
            name={marker.name}
            detail={marker.repositories.join(", ") || "every repository"}
            onEdit={() => open(marker)}
            onDelete={() => void drop(() => dropMarker(marker.id))}
          >
            <p className="text-sm text-muted-foreground">
              {kinds[marker.match]} &ldquo;{marker.pattern}&rdquo;: labels it {marker.label}
              {marker.keepOut && ", and keeps it out of Needs review"}
            </p>
          </ConfigRow>
        ))}
      </ConfigSection>
      <ConfigDialog
        title={form?.id === undefined ? "New title marker" : "Edit title marker"}
        open={form !== null}
        onClose={close}
        onSave={() => void save()}
        problem={problem}
        busy={busy}
      >
        {form && (
          <>
            <Field>
              <FieldLabel>Name</FieldLabel>
              <Input required maxLength={100} value={form.name} onChange={(event) => set({ name: event.target.value })} />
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
              <FieldLabel>The title</FieldLabel>
              <SegmentedControl
                aria-label="How the title matches"
                value={form.match}
                onValueChange={(next) => next && set({ match: next as Marker["match"] })}
              >
                <SegmentedControlIndicator />
                {Object.entries(kinds).map(([value, label]) => (
                  <SegmentedControlItem key={value} value={value}>
                    {label}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
              <Input
                required
                maxLength={200}
                aria-label="Pattern"
                placeholder={form.match === "regex" ? "^wip\\b" : "DONT MERGE"}
                value={form.pattern}
                onChange={(event) => set({ pattern: event.target.value })}
              />
              <FieldDescription>
                Case does not matter. Starts with looks past a prefix such as &ldquo;fix(ABC-1): &rdquo;.
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel>Label</FieldLabel>
              <Input
                required
                maxLength={40}
                placeholder="staging image"
                value={form.label}
                onChange={(event) => set({ label: event.target.value })}
              />
            </Field>
            <label className="flex items-center justify-between gap-4">
              <span className="flex flex-col">
                Keep out of Needs review
                <span className="text-sm text-muted-foreground">
                  It also leaves the count of reviews you owe. The Shown filter still finds it.
                </span>
              </span>
              <Switch checked={form.keepOut} onCheckedChange={(keepOut) => set({ keepOut })}>
                <SwitchThumb />
              </Switch>
            </label>
            <Field>
              <FieldLabel>Try a title</FieldLabel>
              <Input value={title} onChange={(event) => setTitle(event.target.value)} />
              <FieldDescription>{tried(form, title) || "Type a title to see whether it matches."}</FieldDescription>
            </Field>
          </>
        )}
      </ConfigDialog>
    </>
  );
}

export { Markers };
