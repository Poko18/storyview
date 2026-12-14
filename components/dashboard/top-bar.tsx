import { Suspense } from "react";
import { CommandPalette } from "./command-palette";
import { OrgCrumb } from "./org-crumb";
import { Requests } from "./requests";
import { Settings } from "./settings";
import { Bone } from "./skeletons";

// The first row of every page: where you are, the search, the review requests, and the settings of the
// agents, which run only in an app you run yourself.
function TopBar({ page }: { page: string }) {
  return (
    <header className="flex items-center justify-between">
      <nav aria-label="Breadcrumb">
        <ol className="flex h-11 items-center gap-3 rounded-full border border-border px-5 text-muted-foreground">
          <li>
            {/* The prerendered page does not know the address's organization yet. */}
            <Suspense fallback={<Bone className="h-4 w-32" />}>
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
        {!process.env.AUTH_GITHUB_ID && <Settings />}
      </div>
    </header>
  );
}

export { TopBar };
