import { lazy, type ReactElement } from "react";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/doctores" }));
vi.mock("~/components/providers/theme-provider", () => ({
  useTheme: () => ({ resolvedTheme: "light" }),
}));
import { Button } from "./button";

/** Server Components hand their children to the client as lazy references. */
function fromServer(element: ReactElement) {
  const reference = lazy(() => Promise.resolve({ default: () => null }));
  return Object.assign(reference, {
    _payload: Promise.resolve(element),
    _init: () => element,
  }) as unknown as ReactElement;
}

async function html(element: ReactElement) {
  const { prelude } = await prerender(element);
  return new Response(prelude).text();
}

describe("Button asChild", () => {
  it("dibuja el enlace que llega diferido desde el servidor", async () => {
    const output = await html(
      <Button asChild>
        {fromServer(<a href="/register">Crear mi consultorio</a>)}
      </Button>,
    );
    expect(output).toContain('href="/register"');
    expect(output).toContain("Crear mi consultorio");
    expect(output).toContain("metal-ring");
  });
});
