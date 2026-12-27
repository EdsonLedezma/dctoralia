import Image from "next/image";
import { cn } from "~/lib/utils";

/** Displays the supplied transparent PNG artwork without recoloring it. */
export function DopilotBrand({
  markOnly = false,
  className,
}: {
  markOnly?: boolean;
  className?: string;
}) {
  const asset = "/docallia-mark.png";
  return (
    <span
      role="img"
      aria-label="Docallia"
      data-brand-asset={asset}
      className={cn(
        "relative inline-flex shrink-0 items-center align-middle",
        markOnly ? "size-9" : "h-10 w-[102px]",
        className,
      )}
    >
      <Image
        alt=""
        aria-hidden="true"
        className={cn("object-contain", markOnly ? "size-full" : "size-7")}
        src={asset}
        width={1024}
        height={1024}
      />
      {!markOnly && (
        <span className="text-foreground ml-1.5 text-[17px] leading-none font-semibold tracking-[-0.07em]">
          Docallia
        </span>
      )}
    </span>
  );
}
