import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Separator } from "@ui-sdk/react/separator";
import Link from "next/link";
import { connection } from "next/server";
import { Fragment, Suspense, type ComponentProps } from "react";
import { token, viewer, type Owner } from "@/lib/github";
import { pins } from "@/lib/pins";
import { sections } from "./data";
import { NavLink } from "./home-link";
import { LiveCount, LiveList, LiveNav, type Kind } from "./live";
import { Bone } from "./skeletons";
import { OrgSwitcher } from "./org-switcher";
import { SidebarLimits } from "./sidebar-limits";

const collapsedHidden = "group-data-collapsed/sidebar:hidden";
// The pages that list something under themselves.
const lists: Record<string, Kind[]> = { "/": ["reviews", "mine"], "/sessions": ["sessions"], "/findings": ["scans"] };

type Account = {
  user?: { name: string; login: string; avatar: string };
  owners: Owner[];
};

async function account(): Promise<Account> {
  // The account is whoever's token this machine has now, so it is read per request, not at build.
  await connection();

  const personal = token();
  // No token, or a rejected one, leaves the sidebar empty. The page next to it says what went wrong.
  const me = personal ? await viewer(personal).catch(() => null) : null;
  return me ? { user: { name: me.name, login: me.login, avatar: me.avatar }, owners: me.owners } : { owners: [] };
}

async function Orgs() {
  return <OrgSwitcher owners={(await account()).owners} />;
}

async function Footer() {
  const { user } = await account();
  if (!user) return null;

  return (
    <div className="flex items-center gap-3 px-1 group-data-collapsed/sidebar:justify-center">
      <Avatar>
        {user.avatar && <AvatarImage src={user.avatar} alt="" />}
        <AvatarFallback>{user.name[0]}</AvatarFallback>
      </Avatar>
      <p className={`flex min-w-0 flex-1 flex-col ${collapsedHidden}`}>
        <span className="truncate font-medium">{user.name}</span>
        <span className="truncate text-sm text-subtle-foreground">@{user.login}</span>
      </p>
    </div>
  );
}

// Its children show once a pin is set. Pins are in this machine's database, so they are read per request.
async function WhenPinned({ children }: { children: React.ReactNode }) {
  await connection();
  return pins().length ? children : null;
}

// The pages that show once a pin is set.
const pinned = new Set(
  sections.flatMap((section) => section.items.filter((item) => item.needsPins).map((item) => item.href)),
);

// The organization and the current page come from the address, which is only known per request.
function Page({ to, ...props }: ComponentProps<typeof NavLink>) {
  const link = (
    <Suspense fallback={<Link href={to} {...props} />}>
      <NavLink to={to} {...props} />
    </Suspense>
  );
  return pinned.has(to) ? (
    <Suspense fallback={null}>
      <WhenPinned>{link}</WhenPinned>
    </Suspense>
  ) : (
    link
  );
}

function Sidebar() {
  return (
    <>
      <Suspense fallback={<Bone className="h-14 shrink-0 rounded-2xl" />}>
        <Orgs />
      </Suspense>

      <LiveNav aria-label="Main">
        {sections.map((section, index) => (
          <div key={section.title} className="flex flex-col gap-1">
            {index > 0 && <Separator className="my-4" />}
            <h2
              className={`px-2 pt-2 pb-2 text-xs font-medium tracking-widest text-subtle-foreground uppercase ${collapsedHidden}`}
            >
              {section.title}
            </h2>
            {section.items.map((item) => {
              const Item = item.href ? Page : "a";
              const list = lists[item.href ?? ""];
              return (
                <Fragment key={item.label}>
                  <Item
                    to={item.href ?? ""}
                    aria-label={item.label}
                    aria-disabled={item.href ? undefined : true}
                    title={item.href ? undefined : "Not built yet"}
                    className="flex h-11 shrink-0 items-center gap-3.5 rounded-xl px-3.5 text-muted-foreground group-data-collapsed/sidebar:justify-center group-data-collapsed/sidebar:px-0 hover:bg-surface hover:text-foreground aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-[current=page]:bg-raised aria-[current=page]:font-medium aria-[current=page]:text-foreground"
                  >
                    <item.icon aria-hidden="true" className="size-4.5 shrink-0" />
                    <span className={collapsedHidden}>{item.label}</span>
                    {list && <LiveCount kind={list[0]} />}
                  </Item>
                  {/* It reads the address, which is known only at request time. */}
                  {list?.map((kind) => (
                    <Suspense key={kind}>
                      <LiveList kind={kind} />
                    </Suspense>
                  ))}
                </Fragment>
              );
            })}
          </div>
        ))}
      </LiveNav>

      <SidebarLimits />

      <Suspense fallback={<Bone className="h-10 shrink-0" />}>
        <Footer />
      </Suspense>
    </>
  );
}

export { Sidebar };
