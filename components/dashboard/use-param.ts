"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { createContext, startTransition, use, useOptimistic, type TransitionStartFunction } from "react";

// The shell provides its own transition here, so it knows when a change of organization is still loading.
const Navigation = createContext<TransitionStartFunction>(startTransition);

// A change that reloads only the table, like a click on a day of the heatmap. The table shows it is loading.
const Listing = createContext<{ pending: boolean; start: TransitionStartFunction }>({
  pending: false,
  start: startTransition,
});

// `path` is where the parameter lives, for a control that also shows on other pages.
function useParam(name: string, fallback: string, path = "") {
  const router = useRouter();
  const params = useSearchParams();
  const [value, setValue] = useOptimistic(params.get(name) ?? fallback);
  const navigate = use(Navigation);

  const set = (next: string | null) => {
    const query = new URLSearchParams(params);
    // A day picked on the heatmap belongs to the view it was picked in.
    query.delete("day");
    query.delete("outcome");
    if (next === null || next === fallback) query.delete(name);
    else query.set(name, next);
    // The control shows the new value at once, while the page loads behind it.
    navigate(() => {
      setValue(next ?? fallback);
      router.push(`${path}?${query}`, { scroll: false });
    });
  };

  return [value, set] as const;
}

export { Listing, Navigation, useParam };
