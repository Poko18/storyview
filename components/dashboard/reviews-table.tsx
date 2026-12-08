"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Button } from "@ui-sdk/react/button";
import { Checkbox, CheckboxGroup, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Input, InputGroup } from "@ui-sdk/react/input";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { ArrowUpDownIcon, Columns3Icon, PlusIcon, SearchIcon, SlidersHorizontalIcon, Table2Icon } from "lucide-react";
import { useState } from "react";
import type { PullRequest } from "@/lib/github";
import { checks, verdicts } from "./data";
import { Swatch } from "./swatch";

const columns = ["Pull request", "Verdict", "Checks", "Open threads", "Updated"];

function ReviewRows({ rows }: { rows: PullRequest[] }) {
  return (
    <CheckboxGroup aria-label="Selected pull requests" allValues={rows.map((row) => row.id)}>
      <table className="w-full text-left text-base">
        <thead>
          <tr className="border-y border-border text-muted-foreground">
            <th className="w-14 pl-8">
              <Checkbox parent aria-label="Select all pull requests">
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
              <th key={column} className="border-l border-border px-6 font-normal whitespace-nowrap">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-ink-800">
              <td className="h-16 pl-8">
                <Checkbox value={row.id} aria-label={`Select ${row.repository} #${row.number}`}>
                  <CheckboxIndicator />
                </Checkbox>
              </td>
              <td className="px-6">
                <span className="flex items-center gap-3 whitespace-nowrap">
                  <Avatar className="size-7">
                    {row.author.avatar && <AvatarImage src={row.author.avatar} alt="" />}
                    <AvatarFallback>{row.author.login[0].toUpperCase()}</AvatarFallback>
                  </Avatar>
                  {row.author.login}
                </span>
              </td>
              <td className="w-full max-w-0 px-6">
                <a href={row.url} target="_blank" rel="noreferrer" className="block truncate hover:underline">
                  {row.title}
                </a>
                <span className="block truncate text-sm text-subtle-foreground">
                  {row.repository} #{row.number}
                </span>
              </td>
              <td className="px-6">
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Swatch square className={verdicts[row.verdict].swatch} />
                  {verdicts[row.verdict].label}
                </span>
              </td>
              <td className="px-6">
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Swatch className={checks[row.checks].swatch} />
                  {checks[row.checks].label}
                </span>
              </td>
              <td className="px-6 tabular-nums">
                {row.unresolved}
                <span className="text-subtle-foreground"> / {row.threads}</span>
              </td>
              <td className="px-6 whitespace-nowrap text-muted-foreground">{row.updated}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="p-8 text-center text-muted-foreground">No pull requests match.</p>}
    </CheckboxGroup>
  );
}

function ReviewsTable({ pulls }: { pulls: PullRequest[] }) {
  const [query, setQuery] = useState("");
  const matches = (row: PullRequest) =>
    `${row.author.login} ${row.repository} ${row.number} ${row.title}`
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  const byRepository = pulls.toSorted((a, b) => a.repository.localeCompare(b.repository));

  return (
    <Tabs defaultValue="all" className="overflow-hidden rounded-3xl border border-border bg-surface">
      <div className="flex items-center gap-6 border-b border-border px-8 pt-3">
        <TabsList aria-label="Pull request views" className="border-b-0">
          <TabsTab value="all">
            <Table2Icon aria-hidden="true" className="size-4.5" />
            Recent pull requests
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
            aria-label="Search pull requests"
            placeholder="Search by author, repository, title…"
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

      <TabsPanel value="all" className="overflow-x-auto">
        <ReviewRows rows={pulls.filter(matches)} />
      </TabsPanel>
      <TabsPanel value="repository" className="overflow-x-auto">
        <ReviewRows rows={byRepository.filter(matches)} />
      </TabsPanel>
    </Tabs>
  );
}

export { ReviewsTable };
