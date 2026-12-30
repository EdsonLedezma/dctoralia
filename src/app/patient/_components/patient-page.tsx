import type { ReactNode } from "react";

/** Same margins and title on every screen of the patient. */
export function PatientPage({
  title,
  description,
  action,
  wide = false,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="bg-background text-foreground px-4 pt-5 pb-8 sm:px-8 sm:pt-8">
      <div
        className={`mx-auto space-y-5 sm:space-y-6 ${wide ? "max-w-6xl" : "max-w-3xl"}`}
      >
        <header className="flex min-h-11 items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl leading-tight font-semibold tracking-[-0.035em] text-balance sm:text-3xl">
              {title}
            </h1>
            {description && (
              <p className="text-muted-foreground mt-1.5 text-sm leading-6">
                {description}
              </p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
        {children}
      </div>
    </div>
  );
}

export function LoadProblem({
  children,
  action,
}: {
  children: ReactNode;
  action: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="border-border bg-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-5 text-sm"
    >
      <p>{children}</p>
      {action}
    </div>
  );
}
