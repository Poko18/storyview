"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { ChevronsUpDownIcon } from "lucide-react";
import type { Owner } from "@/lib/github";
import { useParam } from "./use-param";

const ALL: Owner = { login: "All organizations", avatar: "" };

function OwnerAvatar({ owner }: { owner: Owner }) {
  return (
    <Avatar className="rounded-lg">
      {owner.avatar && <AvatarImage src={owner.avatar} alt="" />}
      <AvatarFallback>{owner.login[0].toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

function OrgSwitcher({ owners }: { owners: Owner[] }) {
  const options = [ALL, ...owners];
  const [login, setLogin] = useParam("org", ALL.login, "/");
  const current = options.find((owner) => owner.login === login) ?? ALL;

  return (
    <Select value={current.login} onValueChange={setLogin} items={options.map((owner) => owner.login)}>
      <SelectTrigger aria-label="Organization">
        <OwnerAvatar owner={current} />
        <span className="flex-1 truncate font-medium group-data-collapsed/sidebar:hidden">
          <SelectValue />
        </span>
        <ChevronsUpDownIcon
          aria-hidden="true"
          className="size-4 text-subtle-foreground group-data-collapsed/sidebar:hidden"
        />
      </SelectTrigger>
      <SelectContent>
        {options.map((owner) => (
          <SelectItem key={owner.login} value={owner.login}>
            <OwnerAvatar owner={owner} />
            {owner.login}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export { OrgSwitcher };
