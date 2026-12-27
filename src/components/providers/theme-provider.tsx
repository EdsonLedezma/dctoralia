"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type Theme = "light" | "dark" | "system";

type ThemeContextValue = {
  theme: Theme;
  resolvedTheme: "light" | "dark";
  systemTheme: "light" | "dark";
  themes: Theme[];
  setTheme: (theme: Theme) => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  resolvedTheme: "light",
  systemTheme: "light",
  themes: ["light", "dark", "system"],
  setTheme: () => undefined,
});

export function ThemeProvider({
  children,
  storageKey = "dopilot-theme",
  defaultTheme = "light",
  enableSystem = true,
  disableTransitionOnChange = true,
}: {
  children: ReactNode;
  storageKey?: string;
  defaultTheme?: Theme;
  enableSystem?: boolean;
  disableTransitionOnChange?: boolean;
}) {
  const [theme, setThemeState] = useState<Theme>(defaultTheme);
  const [systemTheme, setSystemTheme] = useState<"light" | "dark">("light");
  const [ready, setReady] = useState(false);

  const applyTheme = useCallback(
    (nextTheme: Theme, system: "light" | "dark") => {
      const resolved =
        nextTheme === "dark"
          ? "dark"
          : enableSystem && nextTheme === "system"
            ? system
            : "light";
      const root = document.documentElement;
      let removeTransitionStyle: (() => void) | undefined;

      if (disableTransitionOnChange) {
        const style = document.createElement("style");
        style.textContent =
          "*,*::before,*::after{transition:none!important;animation-duration:0.01ms!important}";
        document.head.appendChild(style);
        removeTransitionStyle = () => style.remove();
      }

      root.classList.remove("light", "dark");
      root.classList.add(resolved);
      root.style.colorScheme = resolved;

      if (removeTransitionStyle) {
        requestAnimationFrame(() =>
          requestAnimationFrame(removeTransitionStyle),
        );
      }
    },
    [disableTransitionOnChange, enableSystem],
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const readSystemTheme = () =>
      setSystemTheme(media.matches ? "dark" : "light");
    const readStoredTheme = () => {
      try {
        const stored = localStorage.getItem(storageKey);
        setThemeState(
          stored === "light" || stored === "dark" || stored === "system"
            ? stored
            : defaultTheme,
        );
      } catch {
        setThemeState(defaultTheme);
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey) readStoredTheme();
    };

    readSystemTheme();
    readStoredTheme();
    setReady(true);
    media.addEventListener("change", readSystemTheme);
    window.addEventListener("storage", onStorage);
    return () => {
      media.removeEventListener("change", readSystemTheme);
      window.removeEventListener("storage", onStorage);
    };
  }, [defaultTheme, storageKey]);

  const resolvedTheme: "light" | "dark" =
    theme === "dark"
      ? "dark"
      : enableSystem && theme === "system"
        ? systemTheme
        : "light";

  useEffect(() => {
    if (!ready) return;
    applyTheme(theme, systemTheme);
  }, [applyTheme, ready, systemTheme, theme]);

  const setTheme = useCallback(
    (nextTheme: Theme) => {
      setThemeState(nextTheme);
      try {
        localStorage.setItem(storageKey, nextTheme);
      } catch {
        // The theme still updates for this session when storage is unavailable.
      }
    },
    [storageKey],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      resolvedTheme,
      systemTheme,
      themes: enableSystem ? ["light", "dark", "system"] : ["light", "dark"],
      setTheme,
    }),
    [enableSystem, resolvedTheme, setTheme, systemTheme, theme],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
