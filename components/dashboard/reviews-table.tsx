"use client";

import { Avatar, AvatarFallback } from "@ui-sdk/react/avatar";
import { Button } from "@ui-sdk/react/button";
import { Checkbox, CheckboxGroup, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Input, InputGroup } from "@ui-sdk/react/input";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { ArrowUpDownIcon, Columns3Icon, PlusIcon, SearchIcon, SlidersHorizontalIcon, Table2Icon } from "lucide-react";
import { useState } from "react";
import { repositories, reviews, severities, verdicts, type Review } from "./data";
import { Swatch } from "./findings-card";

const columns = ["Repository", "Severity", "Verdict", "Findings", "Updated"];

const byRepository = reviews.toSorted((a, b) => a.repository.localeCompare(b.repository));

function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("");
}

function ReviewRows({ rows }: { rows: Review[] }) {
  return (
    <CheckboxGroup aria-label="Selected reviews" allValues={rows.map((row) => row.id)}>
      <table className="w-full text-left text-base">
        <thead>
          <tr className="border-y border-border text-muted-foreground">
            <th className="w-14 pl-8">
              <Checkbox parent aria-label="Select all reviews">
                <CheckboxIndicator />
              </Checkbox>
            </th>
            <th className="h-16 px-6 font-normal">
              <span className="flex items-center justify-between">
                Author
                <Button data-variant="ghost" aria-label="Add column">
                  <PlusIcon aria-hidden="true" className="size-4.5" />
                </Button>
              </span>
            </th>
            {columns.map((column) => (
              <th key={column} className="border-l border-border px-6 font-normal">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-ink-800">
              <td className="h-16 pl-8">
                <Checkbox value={row.id} aria-label={`Select review ${row.id} by ${row.author}`}>
                  <CheckboxIndicator />
                </Checkbox>
              </td>
              <td className="px-6">
                <span className="flex items-center gap-3">
                  <Avatar className={`size-7 text-ink-950 ${row.avatar}`}>
                    <AvatarFallback>{initials(row.author)}</AvatarFallback>
                  </Avatar>
                  {row.author}
                </span>
              </td>
              <td className="px-6">
                <span className="flex items-center gap-3">
                  <Avatar className={`size-7 text-ink-950 ${repositories[row.repository]}`}>
                    <AvatarFallback>{row.repository[0].toUpperCase()}</AvatarFallback>
                  </Avatar>
                  {row.repository}
                  <span className="text-subtle-foreground">#{row.id}</span>
                </span>
              </td>
              <td className="px-6">
                <span className="flex items-center gap-2.5">
                  <Swatch square className={severities[row.severity].swatch} />
                  {severities[row.severity].label}
                </span>
              </td>
              <td className="px-6">
                <span className="flex items-center gap-2.5">
                  <Swatch className={verdicts[row.verdict].swatch} />
                  {verdicts[row.verdict].label}
                </span>
              </td>
              <td className="px-6 tabular-nums">{row.findings}</td>
              <td className="px-6 text-muted-foreground">{row.updated}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="p-8 text-center text-muted-foreground">No reviews match.</p>}
    </CheckboxGroup>
  );
}

function ReviewsTable() {
  const [query, setQuery] = useState("");
  const matches = (row: Review) =>
    `${row.author} ${row.repository} ${row.id}`.toLowerCase().includes(query.trim().toLowerCase());

  return (
    <Tabs defaultValue="all" className="overflow-hidden rounded-3xl border border-border bg-surface">
      <div className="flex items-center gap-6 border-b border-border px-8 pt-3">
        <TabsList aria-label="Review views" className="border-b-0">
          <TabsTab value="all">
            <Table2Icon aria-hidden="true" className="size-4.5" />
            All reviews
          </TabsTab>
          <TabsTab value="repository">
            <Columns3Icon aria-hidden="true" className="size-4.5" />
            By repository
          </TabsTab>
        </TabsList>
        <Button data-variant="ghost" aria-label="Add view">
          <PlusIcon aria-hidden="true" className="size-4.5" />
        </Button>
      </div>

      <div className="flex gap-3 px-8 py-6">
        <InputGroup className="w-96">
          <SearchIcon aria-hidden="true" className="size-4" />
          <Input
            type="search"
            aria-label="Search reviews"
            placeholder="Search by author, repository…"
            value={query}
            onValueChange={setQuery}
          />
        </InputGroup>
        <Button>
          <SlidersHorizontalIcon aria-hidden="true" className="size-4" />
          Filter
        </Button>
        <Button>
          <ArrowUpDownIcon aria-hidden="true" className="size-4" />
          Sort by
        </Button>
      </div>

      <TabsPanel value="all">
        <ReviewRows rows={reviews.filter(matches)} />
      </TabsPanel>
      <TabsPanel value="repository">
        <ReviewRows rows={byRepository.filter(matches)} />
      </TabsPanel>
    </Tabs>
  );
}

export { ReviewsTable };
