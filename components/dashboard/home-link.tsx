"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import type { ComponentProps } from "react";

// A link to the list of reviews that keeps the organization you are in.
function HomeLink(props: Omit<ComponentProps<typeof Link>, "href">) {
  const { owner } = useParams<{ owner?: string }>();
  const org = useSearchParams().get("org") ?? owner;
  return <Link href={org ? `/?org=${encodeURIComponent(org)}` : "/"} {...props} />;
}

export { HomeLink };
