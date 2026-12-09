"use client";

import {
  Combobox,
  ComboboxChip,
  ComboboxChipRemove,
  ComboboxChips,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxList,
  ComboboxValue,
} from "@ui-sdk/react/combobox";
import { CheckIcon, XIcon } from "lucide-react";

type Option = { value: string; label?: string; note?: string; avatar?: string };

// Pick several from a list by searching it. What is picked shows as chips in the box.
function Picker({
  label,
  placeholder,
  options,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  options: Option[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  // Something picked earlier stays shown when the list no longer has it.
  const all: Option[] = [
    ...options,
    ...value.filter((item) => options.every((option) => option.value !== item)).map((item) => ({ value: item })),
  ];
  const face = (option: Option) =>
    option.avatar && (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={option.avatar} alt="" className="size-5 rounded-full" />
    );
  return (
    <Combobox multiple value={value} onValueChange={(next) => onChange(next as string[])}>
      <ComboboxChips>
        <ComboboxValue>
          {(state) =>
            (state.value as string[]).map((item) => {
              const option = all.find((one) => one.value === item)!;
              return (
                <ComboboxChip key={item} value={item}>
                  {face(option)}
                  {option.label ?? item}
                  <ComboboxChipRemove aria-label={`Remove ${option.label ?? item}`}>
                    <XIcon aria-hidden="true" />
                  </ComboboxChipRemove>
                </ComboboxChip>
              );
            })
          }
        </ComboboxValue>
        <ComboboxInput aria-label={label} placeholder={value.length ? "Add another…" : placeholder} />
      </ComboboxChips>
      <ComboboxContent>
        <ComboboxEmpty>Nothing matches.</ComboboxEmpty>
        <ComboboxList>
          {all.map((option) => (
            <ComboboxItem key={option.value} value={option.value} label={option.label ?? option.value}>
              <span className="flex min-w-0 flex-1 items-center gap-2.5">
                {face(option)}
                <span className="truncate">{option.label ?? option.value}</span>
                {option.note && <span className="text-sm text-subtle-foreground">{option.note}</span>}
              </span>
              <ComboboxItemIndicator>
                <CheckIcon aria-hidden="true" />
              </ComboboxItemIndicator>
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

export { Picker };
export type { Option };
