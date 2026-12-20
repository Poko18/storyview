"use client";

import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { useState } from "react";
import { checkPin, dropPin, keepPin } from "@/app/actions";
import type { Marker } from "@/lib/markers";
import type { Pin } from "@/lib/pins";
import { ConfigDialog, ConfigRow, ConfigSection, useConfig } from "./config-list";
import { Picker, type Option } from "./picker";

type Form = Omit<Pin, "id"> & { id?: number };
const blank: Form = { name: "", source: "", branch: "", deploy: "", file: "", pattern: "" };
const NONE = "none";

// Commits of one repository pinned in a file of another, for the Not shipped yet page.
function Pins({ pins, markers, repositories }: { pins: Pin[]; markers: Marker[]; repositories: Option[] }) {
  const { form, set, open, close, save, drop, problem, busy } = useConfig<Form>(keepPin);
  const [checked, setChecked] = useState("");

  const text = (label: string, field: "name" | "branch" | "file" | "pattern", rest: React.ComponentProps<typeof Input> = {}) =>
    form && (
      <Field>
        <FieldLabel>{label}</FieldLabel>
        <Input value={form[field] ?? ""} onChange={(event) => set({ [field]: event.target.value })} {...rest} />
      </Field>
    );
  // One repository: the Picker picks several, so the newest pick replaces the one before.
  const repository = (label: string, field: "source" | "deploy") =>
    form && (
      <Field>
        <FieldLabel>{label}</FieldLabel>
        <Picker
          label={label}
          placeholder="owner/name"
          options={repositories}
          value={form[field] ? [form[field]] : []}
          onChange={(next) => set({ [field]: next.at(-1) ?? "" })}
        />
      </Field>
    );
  const marker = (label: string, field: "staging" | "release") =>
    form && (
      <Field>
        <FieldLabel>{label}</FieldLabel>
        <Select
          value={String(form[field] ?? NONE)}
          onValueChange={(next) => set({ [field]: next === NONE ? undefined : Number(next) })}
          items={[
            { value: NONE, label: "None" },
            ...markers.map((item) => ({ value: String(item.id), label: item.name })),
          ]}
        >
          <SelectTrigger aria-label={label}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>None</SelectItem>
            {markers.map((item) => (
              <SelectItem key={item.id} value={String(item.id)}>
                {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    );

  return (
    <>
      <ConfigSection
        label="Pins"
        note="Each is a repository whose commits a file of another repository pins, like a Dockerfile. The Not shipped yet page shows what each pin does not ship."
        add="New pin"
        onAdd={() => {
          setChecked("");
          open(blank);
        }}
      >
        {pins.map((pin) => (
          <ConfigRow
            key={pin.id}
            name={pin.name}
            detail={`${pin.source} in ${pin.deploy}/${pin.file}`}
            onEdit={() => {
              setChecked("");
              open(pin);
            }}
            onDelete={() => void drop(() => dropPin(pin.id))}
          />
        ))}
      </ConfigSection>
      <ConfigDialog
        title={form?.id === undefined ? "New pin" : "Edit pin"}
        open={form !== null}
        onClose={close}
        onSave={() => void save()}
        problem={problem}
        busy={busy}
      >
        {form && (
          <>
            {text("Name", "name", { required: true, maxLength: 100 })}
            {repository("Source repository", "source")}
            {text("Source branch", "branch", { placeholder: "The default branch" })}
            {repository("Deploy repository", "deploy")}
            {text("File", "file", { required: true, placeholder: "images/app.Dockerfile" })}
            <Field>
              <FieldLabel>Pattern</FieldLabel>
              <Input value={form.pattern ?? ""} onChange={(event) => set({ pattern: event.target.value })} />
              <FieldDescription>
                Leave it empty for the first full SHA after the source&apos;s clone. Otherwise a regex with the SHA in its
                first group.
              </FieldDescription>
            </Field>
            {marker("Staging marker", "staging")}
            {marker("Release marker", "release")}
            <p className="flex items-center gap-3">
              <Button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setChecked("Reading the file…");
                  const answer = await checkPin(form).catch(() => ({ error: "The app did not answer." }));
                  setChecked("sha" in answer ? `Pinned at ${answer.sha}.` : answer.error);
                }}
              >
                Check
              </Button>
              <span role="status" className="text-sm text-muted-foreground">
                {checked}
              </span>
            </p>
          </>
        )}
      </ConfigDialog>
    </>
  );
}

export { Pins };
