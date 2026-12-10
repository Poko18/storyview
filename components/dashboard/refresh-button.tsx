"use client";

import { Button } from "@ui-sdk/react/button";
import { LoaderCircleIcon, RefreshCwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import { fresh, refresh } from "@/app/actions";
import { Navigation } from "./use-param";

const old = (seconds: number) =>
  seconds < 60
    ? "just now"
    : seconds < 3600
      ? `${Math.round(seconds / 60)}m ago`
      : `${Math.round(seconds / 3600)}h ago`;

// The button, and beside it what the page shows: how old it is, and when newer data is on its way. The
// page is drawn from the last answers of GitHub, so it asks here until the new ones are in, then redraws.
function RefreshButton() {
  const navigate = use(Navigation);
  const router = useRouter();
  const [state, setState] = useState<Awaited<ReturnType<typeof fresh>>>(null);
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stamp: number | undefined;
    // Newer answers that came in while the page was drawn are newer than the first stamp asked for here.
    const drawn = Date.now() - 5000;
    let live = true;
    const ask = async () => {
      const now = await fresh().catch(() => null);
      if (!live) return;
      setState(now);
      // A newer answer is in than the one the page was drawn from.
      if (now && now.stamp > (stamp ?? drawn)) router.refresh();
      stamp = now?.stamp ?? stamp;
      timer = setTimeout(ask, now?.refreshing ? 1500 : 5000);
    };
    timer = setTimeout(ask, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [router, asked]);

  return (
    <span className="flex items-center gap-4">
      {state?.refreshing ? (
        <span role="status" className="flex items-center gap-2 text-sm text-lilac">
          <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin" />
          Getting fresh data
        </span>
      ) : state?.error ? (
        <span role="alert" className="max-w-md truncate text-sm text-coral" title={state.error}>
          Showing saved data. {state.error}
        </span>
      ) : (
        state?.age != null && <span className="text-sm text-subtle-foreground">Updated {old(state.age)}</span>
      )}
      <Button
        onClick={() => {
          // The page stays as it is and is redrawn when the new answers are in. Only an app that keeps no
          // answers has to wait for them, and shows that on the whole page.
          if (state) void refresh().then(() => router.refresh());
          else navigate(refresh);
          setAsked((count) => count + 1);
        }}
      >
        <RefreshCwIcon aria-hidden="true" className="size-4" />
        Refresh
      </Button>
    </span>
  );
}

export { RefreshButton };
