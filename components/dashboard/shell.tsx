"use client";

import { Button } from "@ui-sdk/react/button";
import { createResizableController, Resizable, ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import { PanelLeftIcon, ScanEyeIcon } from "lucide-react";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { useState } from "react";

const SIDEBAR = "sidebar";

function Shell({ sidebar, children }: { sidebar: React.ReactNode; children: React.ReactNode }) {
  const [panels] = useState(createResizableController);
  const toggle = () => {
    if (!panels.expand(SIDEBAR)) panels.collapse(SIDEBAR);
  };
  useShortcut("mod+b", toggle, { description: "Toggle sidebar" });

  return (
    <Resizable controller={panels} autoSaveId="shell">
      <ResizablePanel
        id={SIDEBAR}
        defaultSize="288px"
        minSize="240px"
        maxSize="420px"
        collapsible
        collapsedSize="72px"
        className="group/sidebar bg-sidebar"
      >
        <aside className="flex h-full flex-col gap-4 p-3">
          <div className="flex items-center gap-2.5 pt-2 pl-2 group-data-collapsed/sidebar:justify-center group-data-collapsed/sidebar:pl-0">
            <ScanEyeIcon aria-hidden="true" className="size-6 group-data-collapsed/sidebar:hidden" />
            <span className="text-2xl font-medium tracking-tight group-data-collapsed/sidebar:hidden">proactive</span>
            <Button
              data-variant="ghost"
              aria-label="Toggle sidebar"
              className="group/toggle ml-auto group-data-collapsed/sidebar:ml-0 group-data-collapsed/sidebar:text-foreground"
              onClick={toggle}
            >
              <ScanEyeIcon
                aria-hidden="true"
                className="hidden size-6 group-data-collapsed/sidebar:block group-data-collapsed/sidebar:group-hover/toggle:hidden group-data-collapsed/sidebar:group-focus-visible/toggle:hidden"
              />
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
      <ResizablePanel>
        <main className="flex h-full flex-col gap-8 overflow-y-auto px-10 py-8">{children}</main>
      </ResizablePanel>
    </Resizable>
  );
}

export { Shell };
