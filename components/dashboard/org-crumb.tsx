"use client";

import { useSearchParams } from "next/navigation";

function OrgCrumb() {
  return useSearchParams().get("org") ?? "All organizations";
}

export { OrgCrumb };
