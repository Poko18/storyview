"use client";

import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import type { ComponentProps } from "react";

// A link of the sidebar. It keeps the organization you are in and marks the page you are on.
function NavLink({ to, ...props }: { to: string } & Omit<ComponentProps<typeof Link>, "href">) {
  const { owner } = useParams<{ owner?: string }>();
  const org = useSearchParams().get("org") ?? owner;
  const path = usePathname();
  // A pull request is one of the reviews.
  const current = to === "/" ? path === "/" || path.startsWith("/pulls") : path.startsWith(to);
  return (
    <Link
      href={org ? `${to}?org=${encodeURIComponent(org)}` : to}
      aria-current={current ? "page" : undefined}
      {...props}
    />
  );
}

export { NavLink };
