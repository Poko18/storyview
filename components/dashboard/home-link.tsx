"use client";

import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import type { ComponentProps } from "react";

// The organization you are in: the one picked, or on a pull request page the one it belongs to.
function useOrg() {
  const { owner } = useParams<{ owner?: string }>();
  return useSearchParams().get("org") ?? owner;
}

// A link of the sidebar. It keeps the organization you are in and marks the page you are on.
function NavLink({ to, ...props }: { to: string } & Omit<ComponentProps<typeof Link>, "href">) {
  const org = useOrg();
  const path = usePathname();
  // A pull request is one of the reviews.
  const base = to.split("?")[0];
  const current = base === "/" ? path === "/" || path.startsWith("/pulls") : path.startsWith(base);
  return (
    <Link
      href={org ? `${to}${to.includes("?") ? "&" : "?"}org=${encodeURIComponent(org)}` : to}
      aria-current={current ? "page" : undefined}
      {...props}
    />
  );
}

export { NavLink, useOrg };
