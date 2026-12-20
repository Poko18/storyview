"use client";

import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { useState } from "react";
import { dropTracker, keepTracker, testTracker } from "@/app/actions";
import type { PublicTracker } from "@/lib/trackers";
import { ConfigDialog, ConfigRow, ConfigSection, useConfig } from "./config-list";
import { Picker, type Option } from "./picker";

// What the form holds: the token only as you type it. A saved one stays on the server.
type Form = Omit<PublicTracker, "id" | "board"> & { id?: number; token: string; board: string };
const blank: Form = {
  name: "",
  site: "",
  email: "",
  token: "",
  tokenSet: false,
  key: "[A-Z][A-Z0-9]+-\\d+",
  repositories: [],
  board: "",
  sprintField: "customfield_10020",
};

const sent = ({ tokenSet, board, ...form }: Form) => (void tokenSet, { ...form, board: board ? Number(board) : undefined });

// Jira sites to read each pull request's ticket from.
function Trackers({ trackers, repositories }: { trackers: PublicTracker[]; repositories: Option[] }) {
  const { form, set, open, close, save, drop, problem, busy } = useConfig<Form>((next) => keepTracker(sent(next)));
  const [tested, setTested] = useState("");

  const text = (label: string, field: keyof Form, rest: React.ComponentProps<typeof Input> = {}) =>
    form && (
      <Field>
        <FieldLabel>{label}</FieldLabel>
        <Input value={String(form[field] ?? "")} onChange={(event) => set({ [field]: event.target.value })} {...rest} />
      </Field>
    );

  return (
    <>
      <ConfigSection
        label="Jira"
        note="Each shows the Jira ticket of the pull requests in its repositories, found by its key in the title or branch."
        add="New Jira site"
        onAdd={() => {
          setTested("");
          open(blank);
        }}
      >
        {trackers.map((tracker) => (
          <ConfigRow
            key={tracker.id}
            name={tracker.name}
            detail={`${tracker.site}, ${tracker.repositories.join(", ") || "every repository"}`}
            onEdit={() => {
              setTested("");
              open({ ...tracker, token: "", board: tracker.board ? String(tracker.board) : "" });
            }}
            onDelete={() => void drop(() => dropTracker(tracker.id))}
          >
            <p className="text-sm text-muted-foreground">
              Keys like {tracker.key}
              {tracker.board ? `, current sprint from board ${tracker.board}` : ", no board for the current sprint"}
            </p>
          </ConfigRow>
        ))}
      </ConfigSection>
      <ConfigDialog
        title={form?.id === undefined ? "New Jira site" : "Edit Jira site"}
        open={form !== null}
        onClose={close}
        onSave={() => void save()}
        problem={problem}
        busy={busy}
      >
        {form && (
          <>
            {text("Name", "name", { required: true, maxLength: 100 })}
            {text("Site", "site", { required: true, placeholder: "https://example.atlassian.net" })}
            {text("Email", "email", { required: true, type: "email" })}
            <Field>
              <FieldLabel>API token</FieldLabel>
              <Input
                type="password"
                autoComplete="off"
                placeholder={form.tokenSet ? "Saved. Type a new one to replace it." : ""}
                required={!form.tokenSet}
                value={form.token}
                onChange={(event) => set({ token: event.target.value })}
              />
              <FieldDescription>
                Make one at id.atlassian.com, under Security. It is kept in plain text in this machine&apos;s Storyview
                database, and only this app&apos;s server uses it.
              </FieldDescription>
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
            {text("Ticket key", "key", { required: true })}
            {text("Board", "board", { inputMode: "numeric", placeholder: "For the current sprint, for example 12" })}
            {text("Sprint field", "sprintField")}
            <p className="flex items-center gap-3">
              <Button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setTested("Asking Jira…");
                  const answer = await testTracker(sent(form)).catch(() => ({ error: "The app did not answer." }));
                  setTested("ok" in answer ? answer.ok : answer.error);
                }}
              >
                Test
              </Button>
              <span role="status" className="text-sm text-muted-foreground">
                {tested}
              </span>
            </p>
          </>
        )}
      </ConfigDialog>
    </>
  );
}

export { Trackers };
