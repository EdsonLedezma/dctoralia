"use client";

import { useEffect, useRef, type ComponentProps } from "react";
import { cn } from "~/lib/utils";
import { registerBeam } from "./beam-controller";

/**
 * The outline of a card. It replaces the parent's border (see `.beam-ring`),
 * takes its real radius and stays inside it, so nothing bleeds outwards.
 */
export function BeamRing() {
  const ring = useRef<HTMLSpanElement>(null);
  useEffect(() => (ring.current ? registerBeam(ring.current) : undefined), []);
  return (
    <span ref={ring} aria-hidden="true" className="beam-ring">
      <span className="beam-light" />
    </span>
  );
}

/** A bordered box with the outline included. */
export function BeamBorder({
  children,
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <div className={cn("relative overflow-hidden", className)} {...props}>
      {children}
      <BeamRing />
    </div>
  );
}

/**
 * Same outline for sections that keep their own element. The parent must be
 * positioned; its radius is read from CSS, `radius` stays for compatibility.
 */
export function BeamOverlay(_props: { radius?: number }) {
  return <BeamRing />;
}
