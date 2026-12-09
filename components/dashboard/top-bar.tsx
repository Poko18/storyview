import { Suspense } from "react";
import { CommandPalette } from "./command-palette";
import { OrgCrumb } from "./org-crumb";
import { Requests } from "./requests";

// The first row of every page: where you are, the search, and the review requests.
function TopBar({ page }: { page: string }) {
  return (
    <header className="flex items-center justify-between">
      <nav aria-label="Breadcrumb">
        <ol className="flex h-11 items-center gap-3 rounded-full border border-border px-5 text-muted-foreground">
          <li>
            <Suspense fallback="All organizations">
              <OrgCrumb />
            </Suspense>
          </li>
          <li aria-hidden="true" className="text-ink-500">
            /
          </li>
          <li aria-current="page" className="text-foreground">
            {page}
          </li>
        </ol>
      </nav>
      <div className="flex items-center gap-3">
        <CommandPalette />
        <Requests />
      </div>
    </header>
  );
}

export { TopBar };
