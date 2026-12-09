import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Button } from "@ui-sdk/react/button";
import { Separator } from "@ui-sdk/react/separator";
import { LogInIcon, LogOutIcon } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ComponentProps } from "react";
import { auth, signIn, signOut } from "@/auth";
import { token, viewer, type Owner } from "@/lib/github";
import { sections } from "./data";
import { HomeLink } from "./home-link";
import { Bone } from "./skeletons";
import { OrgSwitcher } from "./org-switcher";

const collapsedHidden = "group-data-collapsed/sidebar:hidden";

type Account = {
  user?: { name: string; login?: string; avatar?: string };
  owners: Owner[];
  signedIn?: boolean;
};

// GITHUB_TOKEN makes this a single-user install with no sign-in. Without it, people sign in through the GitHub App.
async function account(): Promise<Account> {
  // Auth.js signs with crypto before it reads the request, which Next's prerender rejects without this.
  await connection();

  const personal = token();
  if (personal) {
    // A rejected token leaves the sidebar empty. The page next to it says what went wrong.
    const me = await viewer(personal).catch(() => null);
    return me ? { user: { name: me.name, login: me.login, avatar: me.avatar }, owners: me.owners } : { owners: [] };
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
  const { user, signedIn } = await account();

  // Without a GitHub App there is nothing to sign in to: the page says how to give the app a token.
  if (!user && !process.env.AUTH_GITHUB_ID) return null;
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
  );
}

// The organization comes from the address, which is only known per request.
function Reviews(props: Omit<ComponentProps<typeof HomeLink>, "href">) {
  return (
    <Suspense fallback={<Link href="/" {...props} />}>
      <HomeLink {...props} />
    </Suspense>
  );
}

function Sidebar() {
  return (
    <>
      <Suspense fallback={<Bone className="h-14 shrink-0 rounded-2xl" />}>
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
            {section.items.map((item) => {
              // Only the list of reviews exists so far. The other pages are still to come.
              const Item = item.current ? Reviews : "a";
              return (
                <Item
                  key={item.label}
                  aria-label={item.label}
                  aria-current={item.current ? "page" : undefined}
                  aria-disabled={item.current ? undefined : true}
                  title={item.current ? undefined : "Not built yet"}
                  className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50 flex h-11 shrink-0 items-center gap-3.5 rounded-xl px-3.5 text-muted-foreground group-data-collapsed/sidebar:justify-center group-data-collapsed/sidebar:px-0 hover:bg-surface hover:text-foreground aria-[current=page]:bg-raised aria-[current=page]:font-medium aria-[current=page]:text-foreground"
                >
                  <item.icon aria-hidden="true" className="size-4.5 shrink-0" />
                  <span className={collapsedHidden}>{item.label}</span>
                </Item>
              );
            })}
          </div>
        ))}
      </nav>

      <Suspense fallback={<Bone className="h-10 shrink-0" />}>
        <Footer />
      </Suspense>
    </>
  );
}

export { Sidebar };
