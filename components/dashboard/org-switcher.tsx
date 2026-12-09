"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { ChevronsUpDownIcon } from "lucide-react";
import { useParams, usePathname } from "next/navigation";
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
  // Activity reads the organization too. From any other page a pick leads to the reviews.
  const [login, setLogin] = useParam("org", ALL.login, usePathname() === "/activity" ? "/activity" : "/");
  // On a pull request page the organization is the one the pull request belongs to.
  const { owner } = useParams<{ owner?: string }>();
  const shown = (login === ALL.login && owner ? owner : login).toLowerCase();
  const current = options.find((option) => option.login.toLowerCase() === shown) ?? ALL;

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
