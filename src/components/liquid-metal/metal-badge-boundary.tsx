"use client";

import { useTheme } from "next-themes";
import type { MetalBadge as MetalBadgeComponent } from "metal-fx";
import { useEffect, useState } from "react";

type MetalBadgeRenderer = typeof MetalBadgeComponent;

export function MetalBadgeBoundary({ label }: { label: string }) {
  const { resolvedTheme } = useTheme();
  const [MetalBadge, setMetalBadge] = useState<MetalBadgeRenderer | null>(null);
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    let active = true;
    void import("metal-fx")
      .then((module) => {
        if (active) setMetalBadge(() => module.MetalBadge);
      })
      .catch(() => {});

    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => setReducedMotion(query.matches);
    updateMotionPreference();
    query.addEventListener("change", updateMotionPreference);

    return () => {
      active = false;
      query.removeEventListener("change", updateMotionPreference);
    };
  }, []);

  if (!MetalBadge || reducedMotion) {
    return (
      <span className="border-border bg-muted text-muted-foreground inline-flex w-fit items-center rounded-full border px-2.5 py-1 text-xs font-medium">
        {label}
      </span>
    );
  }

  return (
    <MetalBadge
      strength={0.62}
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      textColor={resolvedTheme === "dark" ? "#fafafa" : "#18181b"}
    >
      {label}
    </MetalBadge>
  );
}
