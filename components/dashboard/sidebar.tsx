import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Button } from "@ui-sdk/react/button";
import { Meter, MeterIndicator, MeterTrack } from "@ui-sdk/react/meter";
import { Separator } from "@ui-sdk/react/separator";
import { LogInIcon, LogOutIcon } from "lucide-react";
import { connection } from "next/server";
import { Suspense } from "react";
import { auth, signIn, signOut } from "@/auth";
import { count, token, viewer, type Owner } from "@/lib/github";
import { sections } from "./data";
import { OrgSwitcher } from "./org-switcher";

const collapsedHidden = "group-data-collapsed/sidebar:hidden";

type Account = {
  user?: { name: string; login?: string; avatar?: string };
  owners: Owner[];
  budget?: { limit: number; remaining: number };
  signedIn?: boolean;
};

// GITHUB_TOKEN makes this a single-user install with no sign-in. Without it, people sign in through the GitHub App.
async function account(): Promise<Account> {
  // Auth.js signs with crypto before it reads the request, which Next's prerender rejects without this.
  await connection();

  const personal = token();
  if (personal) {
    const me = await viewer(personal);
    return { user: { name: me.name, login: me.login, avatar: me.avatar }, owners: me.owners, budget: me.budget };
  }

  const session = await auth();
  if (!session?.user) return { owners: [] };
  return {
    user: { name: session.user.name ?? "", login: session.login, avatar: session.user.image ?? undefined },
    owners: session.orgs,
    signedIn: true,
  };
}

async function Orgs() {
  return <OrgSwitcher owners={(await account()).owners} />;
}

async function Footer() {
  const { user, owners, budget, signedIn } = await account();

  if (!user) {
    return (
      <form
        action={async () => {
          "use server";
          await signIn("github");
        }}
      >
        <Button type="submit" className="w-full">
          <LogInIcon aria-hidden="true" className="size-4" />
          <span className={collapsedHidden}>Sign in with GitHub</span>
        </Button>
      </form>
    );
  }

  return (
    <>
      {budget && (
        <section
          aria-label="GitHub API budget"
          className={`flex flex-col gap-1.5 rounded-3xl border border-border bg-surface p-4 ${collapsedHidden}`}
        >
          <div className="mb-2 flex w-fit items-center rounded-full border border-border bg-background p-1 pr-2.5">
            {owners.slice(0, 4).map((owner) => (
              <Avatar key={owner.login} className="-mr-1.5 border-2 border-background">
                <AvatarImage src={owner.avatar} alt="" />
                <AvatarFallback>{owner.login[0].toUpperCase()}</AvatarFallback>
              </Avatar>
            ))}
            {owners.length > 4 && <span className="pl-3 text-xs text-muted-foreground">+{owners.length - 4}</span>}
          </div>
          <p className="font-medium">GitHub API</p>
          <p className="text-sm text-muted-foreground">
            {count(budget.remaining)} of {count(budget.limit)} points left
          </p>
          <Meter value={budget.remaining} max={budget.limit} aria-label="GitHub API points left">
            <MeterTrack>
              <MeterIndicator />
            </MeterTrack>
          </Meter>
          <p className="text-xs text-subtle-foreground">Resets every hour</p>
        </section>
      )}

      <div className="flex items-center gap-3 px-1 group-data-collapsed/sidebar:justify-center">
        <Avatar>
          {user.avatar && <AvatarImage src={user.avatar} alt="" />}
          <AvatarFallback>{user.name[0]}</AvatarFallback>
        </Avatar>
        <p className={`flex min-w-0 flex-1 flex-col ${collapsedHidden}`}>
          <span className="truncate font-medium">{user.name}</span>
          <span className="truncate text-sm text-subtle-foreground">@{user.login}</span>
        </p>
        {signedIn && (
          <form
            className={collapsedHidden}
            action={async () => {
              "use server";
              await signOut();
            }}
          >
            <Button type="submit" data-variant="ghost" aria-label="Sign out">
              <LogOutIcon aria-hidden="true" className="size-4" />
            </Button>
          </form>
        )}
      </div>
    </>
  );
}

function Sidebar() {
  return (
    <>
      <Suspense>
        <Orgs />
      </Suspense>

      <nav aria-label="Main" className="flex flex-1 flex-col gap-1 overflow-y-auto">
        {sections.map((section, index) => (
          <div key={section.title} className="flex flex-col gap-1">
            {index > 0 && <Separator className="my-4" />}
            <h2
              className={`px-2 pt-2 pb-2 text-xs font-medium tracking-widest text-subtle-foreground uppercase ${collapsedHidden}`}
            >
              {section.title}
            </h2>
            {section.items.map((item) => (
              <a
                key={item.label}
                href="#"
                aria-label={item.label}
                aria-current={item.current ? "page" : undefined}
                className="flex h-11 shrink-0 items-center gap-3.5 rounded-xl px-3.5 text-muted-foreground group-data-collapsed/sidebar:justify-center group-data-collapsed/sidebar:px-0 hover:bg-surface hover:text-foreground aria-[current=page]:bg-raised aria-[current=page]:font-medium aria-[current=page]:text-foreground"
              >
                <item.icon aria-hidden="true" className="size-4.5 shrink-0" />
                <span className={collapsedHidden}>{item.label}</span>
              </a>
            ))}
          </div>
        ))}
      </nav>

      <Suspense>
        <Footer />
      </Suspense>
    </>
  );
}

export { Sidebar };
