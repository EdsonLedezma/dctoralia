"use client";

import { BorderBeam } from "border-beam";
import type { BorderBeamProps } from "border-beam";
import { useTheme } from "~/components/providers/theme-provider";
import { useEffect, useState } from "react";

const RADIUS_TOKENS: Record<string, number> = {
  "rounded-md": 6,
  "rounded-lg": 8,
  "rounded-xl": 12,
  "rounded-2xl": 16,
  "rounded-3xl": 24,
  "rounded-full": 9999,
};

/** Last radius utility in a class list, so the trail follows the real corner. */
function radiusFromClassName(className?: string) {
  let radius: number | undefined;
  for (const token of className?.split(/\s+/) ?? []) {
    const arbitrary = /^rounded-\[(\d+(?:\.\d+)?)px\]$/.exec(token);
    if (arbitrary) radius = Number(arbitrary[1]);
    else if (token in RADIUS_TOKENS) radius = RADIUS_TOKENS[token];
  }
  return radius;
}

/**
 * Animated trail around a border. It renders the bordered element itself,
 * so layout classes keep working; it pauses for reduced motion.
 */
export function BeamBorder({
  children,
  size = "md",
  colorVariant = "colorful",
  strength = 0.7,
  className,
  ...props
}: Omit<
  BorderBeamProps,
  "theme" | "active" | "size" | "colorVariant" | "strength"
> & {
  size?: BorderBeamProps["size"];
  colorVariant?: BorderBeamProps["colorVariant"];
  strength?: number;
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
      borderRadius={radiusFromClassName(className)}
      {...props}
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

/**
 * Trail drawn over the border of the nearest positioned ancestor. Use it
 * inside sections that must keep their own element, animation or sticky
 * layout; give the parent `relative` (or another positioning).
 */
export function BeamOverlay({
  radius,
  strength = 0.55,
}: {
  radius: number;
  strength?: number;
}) {
  return (
    <BeamBorder
      aria-hidden="true"
      strength={strength}
      borderRadius={radius}
      className="pointer-events-none absolute inset-0"
      style={{ position: "absolute" }}
    >
      {null}
    </BeamBorder>
  );
}
