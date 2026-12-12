"use client";

import {
  Combobox,
  ComboboxChip,
  ComboboxChipRemove,
  ComboboxChips,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxClear,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxList,
  ComboboxValue,
} from "@ui-sdk/react/combobox";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { ArrowUpDownIcon, CheckIcon, SearchIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";

type Picked = Record<string, string[]>;
type Options = { field: string; label: string; options: [value: string, label: string][] };

const same = (a: Picked, b: Picked) =>
  JSON.stringify(
    Object.entries(a)
      .filter(([, values]) => values.length)
      .toSorted(),
  ) === JSON.stringify(Object.entries(b).toSorted());

// The bar above a table: a search box that also holds the filters, the Filter and Sort menus, and quick filters.
function Toolbar({
  noun,
  placeholder,
  groups,
  picked,
  onPick,
  query,
  onQuery,
  sorts,
  sort,
  onSort,
  presets,
}: {
  noun: string;
  placeholder: string;
  groups: Options[];
  picked: Picked;
  onPick: (next: Picked) => void;
  query: string;
  onQuery: (text: string) => void;
  sorts: Record<string, string>;
  sort: string;
  onSort: (key: string) => void;
  presets: { id: string; label: string; picked: Picked; count: number }[];
}) {
  const active = Object.values(picked).flat().length;
  // A filter travels as "field:value" through the search box, the Filter menu and the table cells.
  const tokens = Object.entries(picked).flatMap(([field, values]) => values.map((value) => `${field}:${value}`));
  const part = (token: string) => {
    const [field, value] = [token.slice(0, token.indexOf(":")), token.slice(token.indexOf(":") + 1)];
    const group = groups.find((item) => item.field === field);
    const label = group?.options.find(([key]) => key === value)?.[1] ?? value;
    return { field, value, label, group: group?.label ?? field };
  };

  return (
    <div className="flex flex-wrap items-start gap-3 px-8 py-6">
      <Combobox
        multiple
        value={tokens}
        onValueChange={(next) => {
          const record: Record<string, string[]> = {};
          for (const token of next as string[]) (record[part(token).field] ??= []).push(part(token).value);
          onPick(record);
        }}
        query={query}
        // Typed text also searches the rows, so it stays when the suggestions close.
        onQueryChange={(text, details) =>
          details.reason === "outside-press" || details.reason === "focus-out" ? details.cancel() : onQuery(text)
        }
        itemToLabel={(token: string) => part(token).label}
      >
        <ComboboxChips className="min-w-64 flex-1">
          <SearchIcon aria-hidden="true" className="size-4 shrink-0 text-subtle-foreground" />
          <ComboboxValue>
            {(state) =>
              (state.value as string[]).map((token) => (
                <ComboboxChip key={token} value={token} title={`${part(token).group}: ${part(token).label}`}>
                  <span className="text-muted-foreground">{part(token).group}</span>
                  <span>{part(token).label}</span>
                  <ComboboxChipRemove aria-label={`Remove ${part(token).group} ${part(token).label}`}>
                    <XIcon aria-hidden="true" />
                  </ComboboxChipRemove>
                </ComboboxChip>
              ))
            }
          </ComboboxValue>
          <ComboboxInput
            aria-label={`Search and filter ${noun}`}
            placeholder={tokens.length ? "Add a filter or search…" : placeholder}
          />
          <ComboboxClear aria-label="Clear filters and search">
            <XIcon aria-hidden="true" />
          </ComboboxClear>
        </ComboboxChips>
        <ComboboxContent>
          <ComboboxEmpty>No filter matches. Rows are searched for this text.</ComboboxEmpty>
          <ComboboxList>
            {groups.map((group) => (
              <ComboboxGroup key={group.field}>
                <ComboboxGroupLabel>{group.label}</ComboboxGroupLabel>
                {group.options.map(([value, label]) => (
                  <ComboboxItem key={value} value={`${group.field}:${value}`} label={label}>
                    {label}
                    <ComboboxItemIndicator>
                      <CheckIcon aria-hidden="true" />
                    </ComboboxItemIndicator>
                  </ComboboxItem>
                ))}
              </ComboboxGroup>
            ))}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <Menu>
        <MenuTrigger>
          <SlidersHorizontalIcon aria-hidden="true" className="size-4" />
          Filter
          {active > 0 && <span className="rounded-full bg-raised px-2 text-sm text-muted-foreground">{active}</span>}
        </MenuTrigger>
        <MenuContent>
          {groups.map((group, index) => (
            <MenuGroup key={group.field}>
              {index > 0 && <MenuSeparator />}
              <MenuGroupLabel>{group.label}</MenuGroupLabel>
              {group.options.map(([value, label]) => (
                <MenuCheckboxItem
                  key={value}
                  value={`${group.field}:${value}`}
                  checked={picked[group.field]?.includes(value) ?? false}
                  onCheckedChange={() => {
                    const chosen = picked[group.field] ?? [];
                    onPick({
                      ...picked,
                      [group.field]: chosen.includes(value)
                        ? chosen.filter((item) => item !== value)
                        : [...chosen, value],
                    });
                  }}
                >
                  <MenuItemIndicator keepMounted>
                    <CheckIcon aria-hidden="true" />
                  </MenuItemIndicator>
                  {label}
                </MenuCheckboxItem>
              ))}
            </MenuGroup>
          ))}
        </MenuContent>
      </Menu>
      <Menu>
        <MenuTrigger>
          <ArrowUpDownIcon aria-hidden="true" className="size-4" />
          Sort by
          <span className="text-muted-foreground">{sorts[sort]}</span>
        </MenuTrigger>
        <MenuContent>
          <MenuRadioGroup value={sort} onValueChange={(value) => value && onSort(value)}>
            {Object.entries(sorts).map(([value, label]) => (
              <MenuRadioItem key={value} value={value}>
                <MenuItemIndicator keepMounted />
                {label}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuContent>
      </Menu>
      <SegmentedControl
        aria-label="Quick filters"
        className="ml-auto"
        value={presets.find((preset) => same(picked, preset.picked))?.id ?? null}
        onValueChange={(next) => onPick(presets.find((preset) => preset.id === next)?.picked ?? {})}
      >
        <SegmentedControlIndicator />
        {presets.map((preset) => (
          <SegmentedControlItem key={preset.id} value={preset.id}>
            {preset.label}
            <span className="ml-2 text-subtle-foreground tabular-nums">{preset.count}</span>
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  );
}

export { Toolbar };
export type { Picked };
