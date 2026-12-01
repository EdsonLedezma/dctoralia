"use client";

import { useTheme } from "next-themes";
import type { MetalText as MetalTextComponent } from "metal-fx";
import { useEffect, useState } from "react";

type MetalTextRenderer = typeof MetalTextComponent;

export function MetalTextBoundary({
  children,
  font,
  className,
}: {
  children: string;
  font: string;
  className?: string;
}) {
  const { resolvedTheme } = useTheme();
  const [MetalText, setMetalText] = useState<MetalTextRenderer | null>(null);
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    let active = true;
    void import("metal-fx")
      .then((module) => {
        if (active) setMetalText(() => module.MetalText);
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

  if (!MetalText || reducedMotion) {
    return <span className={className}>{children}</span>;
  }

  return (
    <MetalText
      font={font}
      color={resolvedTheme === "dark" ? "#fafafa" : "#18181b"}
      strength={0.58}
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      className={className}
    >
      {children}
    </MetalText>
  );
}
