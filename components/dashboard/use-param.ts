"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useOptimistic, useTransition } from "react";

function useParam(name: string, fallback: string) {
  const router = useRouter();
  const params = useSearchParams();
  const [value, setValue] = useOptimistic(params.get(name) ?? fallback);
  const [, startTransition] = useTransition();

  const set = (next: string | null) => {
    const query = new URLSearchParams(params);
    if (next === null || next === fallback) query.delete(name);
    else query.set(name, next);
    // The control shows the new value at once, while the page loads behind it.
    startTransition(() => {
      setValue(next ?? fallback);
      router.push(`?${query}`, { scroll: false });
    });
  };

  return [value, set] as const;
}

export { useParam };
