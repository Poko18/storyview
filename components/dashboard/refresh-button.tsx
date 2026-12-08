"use client";

import { Button } from "@ui-sdk/react/button";
import { RefreshCwIcon } from "lucide-react";
import { use } from "react";
import { refresh } from "@/app/actions";
import { Navigation } from "./use-param";

function RefreshButton() {
  const navigate = use(Navigation);

  return (
    <Button onClick={() => navigate(refresh)}>
      <RefreshCwIcon aria-hidden="true" className="size-4" />
      Refresh
    </Button>
  );
}

export { RefreshButton };
