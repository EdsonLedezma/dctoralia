"use client";

import * as React from "react";
import { Slot as SlotPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { usePathname } from "next/navigation";

import { MetalRing } from "~/components/liquid-metal/metal-ring";
import { cn } from "~/lib/utils";

const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-[background-color,border-color,color,opacity,transform,box-shadow] duration-150 ease-out active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:ring-ring/70 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-invalid:ring-destructive/20 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: "metal-button relative isolate font-semibold",
        floating: "glass-bubble glass-floating",
        destructive:
          "bg-destructive text-primary-foreground shadow-xs hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40",
        outline: "glass-bubble glass-bubble-secondary",
        secondary: "glass-bubble glass-bubble-secondary",
        ghost:
          "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-9 px-3 py-1.5 has-[>svg]:px-3 pointer-coarse:min-h-11 pointer-coarse:px-4",
        sm: "h-8 gap-1.5 px-3 has-[>svg]:px-2.5 pointer-coarse:min-h-11",
        lg: "h-10 px-5 has-[>svg]:px-4 pointer-coarse:min-h-12",
        icon: "size-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

/** The ring follows the size of the button: polished edge, never a frame. */
const ringThickness = { default: 2, sm: 1.5, lg: 2.5, icon: 1.5 } as const;

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  backdrop,
  metal,
  children,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    backdrop?: "plain" | "content" | "media";
    /**
     * The animated ring marks the main action of a view. Set it to false when
     * a primary button repeats, for example once per row of a list.
     */
    metal?: boolean;
  }) {
  const pathname = usePathname();
  const Comp = asChild ? SlotPrimitive.Root : "button";
  const primary = (variant ?? "default") === "default";

  return (
    <Comp
      data-slot="button"
      data-backdrop={backdrop}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    >
      {primary && metal !== false && !props.disabled && (
        <MetalRing
          preset={pathname === "/" ? "chromatic" : "silver"}
          thickness={ringThickness[size ?? "default"]}
        />
      )}
      {asChild ? (
        <SlotPrimitive.Slottable>{children}</SlotPrimitive.Slottable>
      ) : (
        children
      )}
    </Comp>
  );
}

export { Button, buttonVariants };
