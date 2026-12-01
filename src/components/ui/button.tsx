"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { usePathname } from "next/navigation";

import { MetalFxBoundary } from "~/components/liquid-metal/metal-fx-boundary";
import { cn } from "~/lib/utils";

const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-[background-color,border-color,color,opacity,transform,box-shadow] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:ring-ring/70 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-invalid:ring-destructive/20 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: "glass-bubble glass-floating font-semibold",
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
        default: "h-9 px-3 py-1.5 has-[>svg]:px-3",
        sm: "h-8 gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-10 px-5 has-[>svg]:px-4",
        icon: "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  backdrop,
  metal,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    backdrop?: "plain" | "content" | "media";
    /** Override the shared metal treatment on a primary button. */
    metal?: boolean;
  }) {
  const pathname = usePathname();
  const Comp = asChild ? Slot : "button";
  const shouldUseMetal =
    metal ?? (variant === "default" || variant === "floating");

  const button = (
    <Comp
      data-slot="button"
      data-backdrop={backdrop}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );

  if (!shouldUseMetal) return button;

  return (
    <MetalFxBoundary
      variant={size === "icon" ? "circle" : "button"}
      preset={pathname === "/" ? "chromatic" : "silver"}
    >
      {button}
    </MetalFxBoundary>
  );
}

export { Button, buttonVariants };
