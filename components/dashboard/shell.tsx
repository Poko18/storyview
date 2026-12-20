"use client";

import { Button } from "@ui-sdk/react/button";
import { createResizableController, Resizable, ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import { PanelLeftIcon } from "lucide-react";
import Link from "next/link";
import { Logo } from "./logo";
import { NavLink } from "./home-link";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { Suspense, useEffect, useState, useTransition } from "react";
import { Listing, Navigation } from "./use-param";

const SIDEBAR = "sidebar";
const home = "flex items-center gap-2.5 group-data-collapsed/sidebar:hidden";
const brand = (
  <>
    <Logo className="size-6" />
    <span className="text-2xl font-medium tracking-tight">storyview</span>
  </>
);

function Shell({ sidebar, children }: { sidebar: React.ReactNode; children: React.ReactNode }) {
  const [panels] = useState(createResizableController);
  const toggle = () => {
    if (!panels.expand(SIDEBAR)) panels.collapse(SIDEBAR);
  };
  useShortcut("mod+b", toggle, { description: "Toggle sidebar" });
  // A narrow window keeps the sidebar to its icons, so the page has the room.
  useEffect(() => {
    const narrow = matchMedia("(max-width: 767px)");
    const fit = () => void (narrow.matches && panels.collapse(SIDEBAR));
    fit();
    narrow.addEventListener("change", fit);
    return () => narrow.removeEventListener("change", fit);
  }, [panels]);

  const [loading, navigate] = useTransition();
  const [pending, start] = useTransition();

  return (
    <Navigation value={navigate}>
      <Listing value={{ pending, start }}>
        <Resizable controller={panels} autoSaveId="shell">
          <ResizablePanel
            id={SIDEBAR}
            defaultSize="240px"
            minSize="240px"
            maxSize="420px"
            collapsible
            collapsedSize="72px"
            className="group/sidebar bg-sidebar"
          >
            <aside data-slot="app-sidebar" className="flex h-full flex-col gap-4 px-3 pb-3">
              <div className="flex items-center gap-2.5 pt-2 pl-2 group-data-collapsed/sidebar:justify-center group-data-collapsed/sidebar:pl-0">
                <Suspense fallback={<Link href="/" className={home}>{brand}</Link>}>
                  <NavLink to="/" aria-current={undefined} className={home}>
                    {brand}
                  </NavLink>
                </Suspense>
                <Button
                  data-variant="ghost"
                  aria-label="Toggle sidebar"
                  className="group/toggle ml-auto group-data-collapsed/sidebar:ml-0 group-data-collapsed/sidebar:text-foreground"
                  onClick={toggle}
                >
                  <Logo className="hidden size-6 group-data-collapsed/sidebar:block group-data-collapsed/sidebar:group-hover/toggle:hidden group-data-collapsed/sidebar:group-focus-visible/toggle:hidden" />
                  <PanelLeftIcon
                    aria-hidden="true"
                    className="size-4.5 group-data-collapsed/sidebar:hidden group-data-collapsed/sidebar:group-hover/toggle:block group-data-collapsed/sidebar:group-focus-visible/toggle:block"
                  />
                </Button>
              </div>
              {sidebar}
            </aside>
          </ResizablePanel>
          <ResizableHandle aria-label="Resize sidebar" />
          <ResizablePanel className="relative">
            {loading && (
              <Progress aria-label="Loading pull requests" className="absolute inset-x-0 top-0 z-10">
                <ProgressTrack>
                  <ProgressIndicator />
                </ProgressTrack>
              </Progress>
            )}
            <main aria-busy={loading} className="group/main flex h-full flex-col gap-8 overflow-y-auto px-10 py-8">
              {children}
            </main>
          </ResizablePanel>
        </Resizable>
      </Listing>
    </Navigation>
  );
}

export { Shell };
