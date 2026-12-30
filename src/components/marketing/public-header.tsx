import Link from "next/link";
import { CircleUserRound } from "lucide-react";
import { DopilotBrand } from "~/components/brand/dopilot-brand";
import { AppearanceSwitcher } from "~/components/shared/appearance-switcher";
import { Button } from "~/components/ui/button";

export function PublicHeader({
  homeHref = "/",
  portalHref = "/login",
  portalLabel = "Iniciar sesión",
}: {
  homeHref?: string;
  portalHref?: string;
  portalLabel?: string;
}) {
  return (
    <header className="border-border bg-background/90 border-b pt-[env(safe-area-inset-top,0px)] backdrop-blur-xl">
      <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-2 px-4 sm:min-h-20 sm:px-8 sm:py-3">
        <Link
          href={homeHref}
          aria-label="Docallia, inicio"
          className="text-foreground focus-visible:ring-ring inline-flex min-h-11 items-center gap-2 rounded-full text-sm font-semibold tracking-tight focus-visible:ring-2"
        >
          <DopilotBrand />
        </Link>
        <nav
          aria-label="Navegación principal"
          className="flex items-center gap-1 sm:gap-2"
        >
          <Button asChild variant="ghost" className="min-h-11 sm:min-h-0">
            <Link href="/doctores">Doctores</Link>
          </Button>
          <Button
            asChild
            variant="ghost"
            className="size-11 px-0 sm:h-9 sm:w-auto sm:px-4"
          >
            <Link href={portalHref} aria-label={portalLabel}>
              <CircleUserRound className="sm:hidden" aria-hidden="true" />
              <span className="hidden sm:inline">{portalLabel}</span>
            </Link>
          </Button>
          <AppearanceSwitcher />
        </nav>
      </div>
    </header>
  );
}
