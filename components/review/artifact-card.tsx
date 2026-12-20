"use client";

import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { ExternalLinkIcon, Maximize2Icon, XIcon } from "lucide-react";
import type { ReactNode } from "react";

function ArtifactCard({
  number,
  name,
  url,
  html,
  children,
}: {
  number: number;
  name: string;
  url: string;
  html?: string;
  children?: ReactNode;
}) {
  const headingId = `artifact-${number}`;
  return (
    <div className="min-w-0">
      <Dialog>
        <article
          aria-labelledby={headingId}
          className="flex flex-col gap-3 rounded-3xl border border-border bg-surface p-6"
        >
          <header className="flex items-center gap-3">
            <h3 id={headingId} className="min-w-0 flex-1 truncate font-medium">
              {name}
            </h3>
            <DialogTrigger render={<Button data-variant="quiet" aria-label={`Expand ${name}`} />}>
              <Maximize2Icon aria-hidden="true" className="size-3.5" />
              Expand
            </DialogTrigger>
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-sm text-muted-foreground hover:text-foreground hover:underline"
            >
              On GitHub
              <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
            </a>
          </header>
          {html !== undefined ? (
            <iframe title={name} sandbox="" srcDoc={html} className="h-52 w-full rounded-xl border border-border" />
          ) : (
            <div className="max-h-52 overflow-y-auto text-sm text-muted-foreground">{children}</div>
          )}
        </article>
        <DialogBackdrop />
        <DialogContent data-variant="artifact">
          <div className="flex items-center gap-3">
            <DialogTitle className="min-w-0 flex-1 truncate text-xl font-medium">{name}</DialogTitle>
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:underline"
            >
              On GitHub
              <ExternalLinkIcon aria-hidden="true" className="size-4" />
            </a>
            <DialogClose render={<Button data-variant="ghost" aria-label="Close" />}>
              <XIcon aria-hidden="true" className="size-4" />
            </DialogClose>
          </div>
          {html !== undefined ? (
            <iframe title={name} sandbox="" srcDoc={html} className="w-full rounded-xl border border-border" />
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto text-muted-foreground">{children}</div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export { ArtifactCard };
