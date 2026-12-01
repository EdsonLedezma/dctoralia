"use client";

import { BorderBeam } from "border-beam";
import type { BorderBeamProps } from "border-beam";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

/** Animated trail around a child's border; pauses for reduced motion. */
export function BeamBorder({
  children,
  size = "md",
  colorVariant = "colorful",
  strength = 0.7,
  className,
}: {
  children: React.ReactNode;
  size?: BorderBeamProps["size"];
  colorVariant?: BorderBeamProps["colorVariant"];
  strength?: number;
  className?: string;
}) {
  const { resolvedTheme } = useTheme();
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => setReducedMotion(query.matches);
    updateMotionPreference();
    query.addEventListener("change", updateMotionPreference);
    return () => query.removeEventListener("change", updateMotionPreference);
  }, []);

  return (
    <BorderBeam
      size={size}
      colorVariant={colorVariant}
      strength={strength}
      active={!reducedMotion}
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      className={className}
    >
      {children}
    </BorderBeam>
  );
}
