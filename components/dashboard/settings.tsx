"use client";

import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { MinusIcon, PlusIcon, SettingsIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { agentsAtOnce, groupBy, keepAgentsAtOnce, keepGroupBy, keepStaleAfter, staleAfter } from "@/app/actions";

const palettes = [
  { value: "ink", label: "Ink" },
  { value: "graphite", label: "Graphite" },
  { value: "flexoki-dark", label: "Flexoki Dark" },
  { value: "flexoki-light", label: "Flexoki Light" },
];

// A whole number from 1 to `max`, stored when you leave the field. Empty goes back to what is stored.
function Count({
  label,
  max,
  value,
  saved,
  onValueChange,
  onCommit,
  children,
}: {
  label: string;
  max: number;
  value: number | null;
  saved: number | null;
  onValueChange: (value: number | null) => void;
  onCommit: (value: number) => void;
  children: React.ReactNode;
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <NumberInput
        min={1}
        max={max}
        value={value}
        disabled={saved === null}
        onValueChange={onValueChange}
        onValueCommit={(next) => (next === null ? onValueChange(saved) : onCommit(next))}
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
      <FieldDescription>{children}</FieldDescription>
    </Field>
  );
}

function Settings() {
  // What the field shows, empty while you type, and what is stored, which the field goes back to when left empty.
  const [most, setMost] = useState<number | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [days, setDays] = useState<number | null>(null);
  const [savedDays, setSavedDays] = useState<number | null>(null);
  const [palette, setPalette] = useState("ink");
  const router = useRouter();
  const [group, setGroup] = useState<string | null>(null);
  const [savedGroup, setSavedGroup] = useState<string | null>(null);
  const [groupProblem, setGroupProblem] = useState("");
  // Stored when you leave the field or press Enter. The table regroups on the server, so the page loads again.
  const keepGroup = async () => {
    if (group === null || group.trim() === savedGroup) return;
    const result = await keepGroupBy(group);
    if (result?.error) return setGroupProblem(result.error);
    setGroupProblem("");
    setSavedGroup(group.trim());
    router.refresh();
  };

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
        setPalette(document.documentElement.dataset.palette ?? "ink");
        void agentsAtOnce().then((limit) => {
          setMost(limit);
          setSaved(limit);
        });
        void staleAfter().then((stale) => {
          setDays(stale);
          setSavedDays(stale);
        });
        void groupBy().then((pattern) => {
          setGroup(pattern);
          setSavedGroup(pattern);
          setGroupProblem("");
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
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Count
          label="Agents at once"
          max={20}
          value={most}
          saved={saved}
          onValueChange={setMost}
          onCommit={(value) => {
            setSaved(value);
            void keepAgentsAtOnce(value);
          }}
        >
          Scans and repairs count toward it but never wait. Reviews wait in
          the queue and start as agents finish.
        </Count>
        <Count
          label="Stale after"
          max={365}
          value={days}
          saved={savedDays}
          onValueChange={setDays}
          onCommit={(value) => {
            setSavedDays(value);
            void keepStaleAfter(value);
          }}
        >
          Days without an update before a pull request counts as stale.
        </Count>
        <Field>
          <FieldLabel>Group by</FieldLabel>
          <Input
            placeholder="[A-Z]+-\d+"
            value={group ?? ""}
            disabled={savedGroup === null}
            onChange={(event) => setGroup(event.target.value)}
            onBlur={() => void keepGroup()}
            onKeyDown={(event) => {
              if (event.key === "Enter") void keepGroup();
            }}
          />
          {groupProblem && (
            <p role="alert" className="text-sm text-coral">
              {groupProblem}
            </p>
          )}
          <FieldDescription>
            A regex. Pull requests with the same match in the title, else the
            branch, show together. Empty for no groups.
          </FieldDescription>
        </Field>
      </PopoverContent>
    </Popover>
  );
}

export { Settings };
