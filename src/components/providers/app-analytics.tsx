"use client";

import { Analytics } from "@vercel/analytics/react";
import { usePathname } from "next/navigation";

export function AppAnalytics() {
  const path = usePathname();
  if (path.startsWith("/consulta/")) return null;
  return (
    <Analytics
      beforeSend={(event) =>
        new URL(event.url, window.location.origin).pathname.startsWith(
          "/consulta/",
        )
          ? null
          : event
      }
    />
  );
}
