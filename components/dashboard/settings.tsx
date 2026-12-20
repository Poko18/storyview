"use client";

import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
} from "@ui-sdk/react/number-input";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@ui-sdk/react/popover";
import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { MinusIcon, PlusIcon, SettingsIcon } from "lucide-react";
import { useState } from "react";
import { agentsAtOnce, keepAgentsAtOnce } from "@/app/actions";

const palettes = [
  { value: "ink", label: "Ink" },
  { value: "graphite", label: "Graphite" },
  { value: "sepia", label: "Sepia" },
  { value: "paper", label: "Paper" },
  { value: "parchment", label: "Parchment" },
];
const knownPalettes = new Set(palettes.map((item) => item.value));

function Settings() {
  // What the field shows, empty while you type, and what is stored, which the field goes back to when left empty.
  const [most, setMost] = useState<number | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [palette, setPalette] = useState("ink");

  const paint = (next: string) => {
    setPalette(next);
    document.documentElement.dataset.palette = next;
    try {
      localStorage.setItem("palette", next);
    } catch {}
  };

  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) return;
        const current = document.documentElement.dataset.palette ?? "ink";
        setPalette(knownPalettes.has(current) ? current : "ink");
        void agentsAtOnce().then((limit) => {
          setMost(limit);
          setSaved(limit);
        });
      }}
    >
      <PopoverTrigger aria-label="Settings" data-variant="bell">
        <SettingsIcon aria-hidden="true" className="size-4" />
      </PopoverTrigger>
      <PopoverContent className="flex w-72 flex-col gap-4">
        <PopoverTitle>Settings</PopoverTitle>
        <Field>
          <FieldLabel>Colors</FieldLabel>
          <Select
            items={palettes}
            value={palette}
            onValueChange={(next) => next && paint(next as string)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {palettes.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                  <SelectItemIndicator />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel>Agents at once</FieldLabel>
          <NumberInput
            min={1}
            max={20}
            value={most}
            disabled={saved === null}
            onValueChange={setMost}
            onValueCommit={(value) => {
              if (value === null) return setMost(saved);
              setSaved(value);
              void keepAgentsAtOnce(value);
            }}
          >
            <NumberInputGroup>
              <NumberInputDecrement aria-label="Fewer">
                <MinusIcon aria-hidden="true" />
              </NumberInputDecrement>
              <NumberInputControl />
              <NumberInputIncrement aria-label="More">
                <PlusIcon aria-hidden="true" />
              </NumberInputIncrement>
            </NumberInputGroup>
          </NumberInput>
          <FieldDescription>
            Scans and repairs count toward it but never wait. Reviews wait in
            the queue and start as agents finish.
          </FieldDescription>
        </Field>
      </PopoverContent>
    </Popover>
  );
}

export { Settings };
