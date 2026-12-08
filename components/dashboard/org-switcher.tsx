"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { ChevronsUpDownIcon } from "lucide-react";
import { useState } from "react";
import type { Org } from "@/auth";

const ALL: Org = { login: "All organizations", avatar: "" };

function OrgAvatar({ org }: { org: Org }) {
  return (
    <Avatar className="rounded-lg">
      {org.avatar && <AvatarImage src={org.avatar} alt="" />}
      <AvatarFallback>{org.login[0].toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

function OrgSwitcher({ orgs }: { orgs: Org[] }) {
  const options = [ALL, ...orgs];
  const [login, setLogin] = useState(ALL.login);
  const current = options.find((org) => org.login === login) ?? ALL;

  return (
    <Select
      value={login}
      onValueChange={(value) => setLogin(value ?? ALL.login)}
      items={options.map((org) => org.login)}
    >
      <SelectTrigger aria-label="Organization">
        <OrgAvatar org={current} />
        <span className="flex-1 truncate font-medium group-data-collapsed/sidebar:hidden">
          <SelectValue />
        </span>
        <ChevronsUpDownIcon
          aria-hidden="true"
          className="size-4 text-subtle-foreground group-data-collapsed/sidebar:hidden"
        />
      </SelectTrigger>
      <SelectContent>
        {options.map((org) => (
          <SelectItem key={org.login} value={org.login}>
            <OrgAvatar org={org} />
            {org.login}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export { OrgSwitcher };
