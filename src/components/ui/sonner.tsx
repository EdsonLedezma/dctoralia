"use client";

import { useTheme } from "~/components/providers/theme-provider";
import { Toaster as Sonner } from "sonner";
import type { ToasterProps } from "sonner";
import { useCompactOverlay } from "~/hooks/use-compact-overlay";

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  // On a phone the bottom belongs to the main action and the tab bar.
  const compact = useCompactOverlay();

  return (
    <Sonner
      position={compact ? "top-center" : "bottom-right"}
      mobileOffset={{
        top: "calc(env(safe-area-inset-top, 0px) + 12px)",
        left: 16,
        right: 16,
      }}
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
