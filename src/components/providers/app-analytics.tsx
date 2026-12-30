"use client";

import { Analytics } from "@vercel/analytics/react";
import { usePathname } from "next/navigation";
import { isPrivatePath } from "./private-paths";

export function AppAnalytics() {
  const path = usePathname();
  if (isPrivatePath(path)) return null;
  return (
    <Analytics
      beforeSend={(event) =>
        isPrivatePath(new URL(event.url, window.location.origin).pathname)
          ? null
          : event
      }
    />
  );
}
