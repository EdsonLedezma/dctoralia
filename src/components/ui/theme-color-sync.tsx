"use client";

import { useEffect } from "react";

/**
 * The appearance is chosen in the app, not only in the system, so the browser
 * bar follows the background that is actually on screen.
 */
export function ThemeColorSync() {
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      const color = getComputedStyle(root)
        .getPropertyValue("--background")
        .trim();
      if (!color) return;
      for (const meta of document.querySelectorAll('meta[name="theme-color"]'))
        meta.setAttribute("content", color);
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return null;
}
