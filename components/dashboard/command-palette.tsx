"use client";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandItemIcon,
  CommandList,
} from "@ui-sdk/react/command";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogShortcut,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { GitPullRequestIcon, SearchIcon } from "lucide-react";
import { useState } from "react";
import { reviews, sections } from "./data";

function CommandPalette() {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger shortcut="mod+k" data-variant="search">
        <SearchIcon aria-hidden="true" className="size-4" />
        Search
        <DialogShortcut />
      </DialogTrigger>
      <DialogBackdrop />
      <DialogContent>
        <DialogTitle className="sr-only">Search</DialogTitle>
        <Command onAction={() => setOpen(false)}>
          <div>
            <SearchIcon aria-hidden="true" />
            <CommandInput aria-label="Search" placeholder="Search pages and reviews…" />
          </div>
          <CommandEmpty>No results.</CommandEmpty>
          <CommandList>
            {sections.map((section) => (
              <CommandGroup key={section.title}>
                <CommandGroupLabel>{section.title}</CommandGroupLabel>
                {section.items.map((item) => (
                  <CommandItem key={item.label} value={item.label}>
                    <CommandItemIcon>
                      <item.icon />
                    </CommandItemIcon>
                    {item.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
            <CommandGroup>
              <CommandGroupLabel>Reviews</CommandGroupLabel>
              {reviews.map((review) => (
                <CommandItem key={review.id} value={review.id}>
                  <CommandItemIcon>
                    <GitPullRequestIcon />
                  </CommandItemIcon>
                  {review.repository} #{review.id}
                  <span className="text-subtle-foreground">{review.author}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

export { CommandPalette };
