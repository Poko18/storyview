import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Button } from "@ui-sdk/react/button";
import { Meter, MeterIndicator, MeterTrack } from "@ui-sdk/react/meter";
import { Separator } from "@ui-sdk/react/separator";
import { LogInIcon, LogOutIcon } from "lucide-react";
import { connection } from "next/server";
import { Suspense } from "react";
import { auth, signIn, signOut } from "@/auth";
import { sections } from "./data";
import { OrgSwitcher } from "./org-switcher";

const seats = [
  { initials: "KA", swatch: "bg-coral" },
  { initials: "EN", swatch: "bg-iris" },
  { initials: "MM", swatch: "bg-mint" },
  { initials: "JR", swatch: "bg-amber" },
];

const collapsedHidden = "group-data-collapsed/sidebar:hidden";

// Auth.js signs with crypto before it reads the request, which Next's prerender rejects without this.
async function currentSession() {
  await connection();
  return auth();
}

async function Orgs() {
  const session = await currentSession();
  return <OrgSwitcher orgs={session?.orgs ?? []} />;
}

async function Account() {
  const session = await currentSession();

  if (!session?.user) {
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
        {session.user.image && <AvatarImage src={session.user.image} alt="" />}
        <AvatarFallback>{session.user.name?.[0]}</AvatarFallback>
      </Avatar>
      <p className={`flex min-w-0 flex-1 flex-col ${collapsedHidden}`}>
        <span className="truncate font-medium">{session.user.name}</span>
        <span className="truncate text-sm text-subtle-foreground">@{session.login}</span>
      </p>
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
    </div>
  );
}

function Sidebar() {
  return (
    <>
      <Suspense fallback={<OrgSwitcher orgs={[]} />}>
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
                className="flex h-11 shrink-0 items-center gap-3.5 rounded-xl px-3.5 group-data-collapsed/sidebar:justify-center group-data-collapsed/sidebar:px-0 text-muted-foreground hover:bg-surface hover:text-foreground aria-[current=page]:bg-raised aria-[current=page]:font-medium aria-[current=page]:text-foreground"
              >
                <item.icon aria-hidden="true" className="size-4.5 shrink-0" />
                <span className={collapsedHidden}>{item.label}</span>
                {item.badge && (
                  <span
                    className={`ml-auto rounded-full bg-raised px-2.5 py-0.5 text-sm text-muted-foreground ${collapsedHidden}`}
                  >
                    {item.badge}
                  </span>
                )}
              </a>
            ))}
          </div>
        ))}
      </nav>

      <section
        aria-label="Plan"
        className={`flex flex-col gap-1.5 rounded-3xl border border-border bg-surface p-4 ${collapsedHidden}`}
      >
        <div className="mb-2 flex w-fit items-center rounded-full border border-border bg-background p-1">
          {seats.map((seat) => (
            <Avatar key={seat.initials} className={`-mr-1.5 border-2 border-background text-ink-950 ${seat.swatch}`}>
              <AvatarFallback>{seat.initials}</AvatarFallback>
            </Avatar>
          ))}
          <span className="px-3 text-xs text-muted-foreground">+3</span>
        </div>
        <p className="font-medium">Team plan</p>
        <p className="text-sm text-muted-foreground">7 of 10 seats · $79/mo</p>
        <Meter value={7} max={10} aria-label="Seats used">
          <MeterTrack>
            <MeterIndicator />
          </MeterTrack>
        </Meter>
        <p className="text-xs text-subtle-foreground">Renews Dec 14</p>
      </section>

      <Suspense>
        <Account />
      </Suspense>
    </>
  );
}

export { Sidebar };
