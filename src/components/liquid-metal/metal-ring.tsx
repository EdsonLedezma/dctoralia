"use client";

import { useTheme } from "~/components/providers/theme-provider";
import type { MetalFx, MetalFxProps } from "metal-fx";
import { useEffect, useState } from "react";

type MetalFxComponent = typeof MetalFx;
let loading: Promise<MetalFxComponent | null> | undefined;

/** One download for every button; without it they keep their own contour. */
function loadMetal() {
  loading ??= import("metal-fx")
    .then((module) => (module.isMetalFxSupported() ? module.MetalFx : null))
    .catch(() => null);
  return loading;
}

/**
 * The metal is a layer inside the button, never a wrapper around it: it takes
 * the button's real box and radius, so there is one outline, the layout
 * classes stay on the button and nothing moves or remounts when WebGL arrives.
 */
export function MetalRing({
  preset = "silver",
  thickness = 2,
}: {
  preset?: MetalFxProps["preset"];
  /** CSS pixels, drawn inwards from the button's edge. */
  thickness?: number;
}) {
  const { resolvedTheme } = useTheme();
  const [Metal, setMetal] = useState<MetalFxComponent | null>(null);

  useEffect(() => {
    let active = true;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      if (query.matches) setMetal(null);
      else
        void loadMetal().then((component) => {
          if (active && !query.matches) setMetal(() => component);
        });
    };
    update();
    query.addEventListener("change", update);
    return () => {
      active = false;
      query.removeEventListener("change", update);
    };
  }, []);

  return (
    <span aria-hidden="true" className="metal-ring">
      {Metal && (
        <Metal
          preset={preset}
          theme={resolvedTheme === "dark" ? "dark" : "light"}
          borderRadius={9999}
          ringCssPx={thickness}
          disableGlow
        >
          <span className="metal-ring-fill" />
        </Metal>
      )}
    </span>
  );
}
