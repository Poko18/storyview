"use client";

import { Button } from "@ui-sdk/react/button";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

// The list-and-dialog of the Automations page, for a kind of setting that is not an automation: title
// markers, Jira trackers and pins. Each is saved by a server action that returns `{ error }` when refused.
function useConfig<F extends object>(keep: (form: F) => Promise<{ error: string } | undefined>) {
  const router = useRouter();
  const [form, setForm] = useState<F | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<F>) => setForm((now) => now && { ...now, ...change });
  const open = (next: F) => {
    setProblem("");
    setForm(next);
  };
  const save = async () => {
    if (!form) return;
    setBusy(true);
    const failed = await keep(form).catch(() => ({ error: "The app did not answer." }));
    setBusy(false);
    setProblem(failed?.error ?? "");
    if (failed?.error) return;
    setForm(null);
    router.refresh();
  };
  const drop = async (remove: () => Promise<void>) => {
    await remove().catch(() => {});
    router.refresh();
  };
  return { form, set, open, close: () => setForm(null), save, drop, problem, busy };
}

function ConfigSection({
  label,
  note,
  add,
  onAdd,
  children,
}: {
  label: string;
  note: string;
  add: string;
  onAdd: () => void;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={label} className="shrink-0 overflow-hidden rounded-3xl border border-border bg-surface">
      <div className="flex items-center justify-between gap-4 px-8 py-6">
        <div className="flex flex-col gap-1">
          <h2 className="font-medium">{label}</h2>
          <p className="text-muted-foreground">{note}</p>
        </div>
        <Button data-variant="primary" onClick={onAdd}>
          <PlusIcon aria-hidden="true" className="size-4" />
          {add}
        </Button>
      </div>
      <ul className="divide-y divide-border border-t border-border empty:hidden">{children}</ul>
    </section>
  );
}

function ConfigRow({
  name,
  detail,
  onEdit,
  onDelete,
  children,
}: {
  name: string;
  detail: string;
  onEdit: () => void;
  onDelete: () => void;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-6 px-8 py-5">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex flex-wrap items-baseline gap-x-3">
          <span className="font-medium">{name}</span>
          <span className="text-sm text-muted-foreground">{detail}</span>
        </p>
        {children}
      </div>
      <Button onClick={onEdit}>Edit</Button>
      <Button data-variant="quiet" aria-label={`Delete ${name}`} onClick={onDelete}>
        Delete
      </Button>
    </li>
  );
}

function ConfigDialog({
  title,
  open,
  onClose,
  onSave,
  problem,
  busy,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  onSave: () => void;
  problem: string;
  busy: boolean;
  children: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogBackdrop />
      <DialogContent data-variant="form">
        <DialogTitle>{title}</DialogTitle>
        {open && (
          <form
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              onSave();
            }}
          >
            {children}
            {problem && (
              <p role="alert" className="text-sm text-coral">
                {problem}
              </p>
            )}
            <p className="flex justify-end gap-3">
              <Button type="button" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" data-variant="primary" disabled={busy}>
                Save
              </Button>
            </p>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export { ConfigDialog, ConfigRow, ConfigSection, useConfig };
