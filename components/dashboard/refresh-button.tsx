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
  const [state, setState] = useState<{ refreshing: boolean; age: number | null } | null>(null);
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let was = false;
    let live = true;
    const ask = async () => {
      const now = await fresh().catch(() => null);
      if (!live) return;
      setState(now);
      const done = was && !now?.refreshing;
      if (done) router.refresh();
      was = Boolean(now?.refreshing);
      timer = setTimeout(ask, was || done ? 1500 : 20_000);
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
      ) : (
        state?.age != null && <span className="text-sm text-subtle-foreground">Updated {old(state.age)}</span>
      )}
      <Button
        onClick={() => {
          navigate(refresh);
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
