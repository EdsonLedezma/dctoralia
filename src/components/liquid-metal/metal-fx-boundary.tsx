"use client";

import { useTheme } from "~/components/providers/theme-provider";
import type { MetalFx, MetalFxProps } from "metal-fx";
import { useEffect, useState } from "react";

type MetalFxComponent = typeof MetalFx;

/** Loads WebGL only after hydration and keeps the button usable without it. */
export function MetalFxBoundary({
  children,
  variant = "button",
  preset = "silver",
  className,
}: {
  children: React.ReactNode;
  variant?: MetalFxProps["variant"];
  preset?: MetalFxProps["preset"];
  className?: string;
}) {
  const { resolvedTheme } = useTheme();
  const [MetalFx, setMetalFx] = useState<MetalFxComponent | null>(null);
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    let active = true;
    void import("metal-fx")
      .then((module) => {
        if (active) setMetalFx(() => module.MetalFx);
      })
      .catch(() => {
        // Keep the normal control if WebGL or the effect cannot initialize.
      });

    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => setReducedMotion(query.matches);
    updateMotionPreference();
    query.addEventListener("change", updateMotionPreference);

    return () => {
      active = false;
      query.removeEventListener("change", updateMotionPreference);
    };
  }, []);

  if (!MetalFx)
    return className ? <div className={className}>{children}</div> : children;

  return (
    <MetalFx
      preset={preset}
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      strength={0.56}
      glowGain={0.35}
      variant={variant}
      paused={reducedMotion}
      disableGlow={reducedMotion}
      className={className}
    >
      {children}
    </MetalFx>
  );
}
