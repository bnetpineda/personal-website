"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

type Theme = "light" | "dark" | "system";

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  resolvedTheme: "light" | "dark";
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

const listeners = new Set<() => void>();
// A failed write still applies in this tab until storage is changed elsewhere or can be written again.
let failedWriteTheme: Theme | null = null;

function getStoredTheme(): Theme {
  if (typeof window === "undefined") return "system";
  if (failedWriteTheme !== null) return failedWriteTheme;
  try {
    return (localStorage.getItem("theme") as Theme) || "system";
  } catch {
    return "system";
  }
}

function subscribeToStorage(callback: () => void) {
  listeners.add(callback);
  const onStorage = () => {
    // The browser only fires storage for changes made by other tabs.
    failedWriteTheme = null;
    callback();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function getServerSnapshot(): Theme {
  return "system";
}

function setTheme(newTheme: Theme) {
  try {
    localStorage.setItem("theme", newTheme);
    failedWriteTheme = null;
  } catch {
    failedWriteTheme = newTheme;
  }
  for (const listener of listeners) listener();
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribeToStorage, getStoredTheme, getServerSnapshot);
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const root = document.documentElement;

    const applyTheme = (newTheme: "light" | "dark") => {
      root.classList.remove("light", "dark");
      root.classList.add(newTheme);
      setResolvedTheme(newTheme);
      // The installed app's status bar takes the page's paper colour in the theme in use, not only the
      // system's (theme-color metas are per prefers-color-scheme, which a chosen theme can differ from).
      const paper = getComputedStyle(root).getPropertyValue("--paper").trim();
      if (paper) for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = paper;
    };

    if (theme === "system") {
      const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      applyTheme(mediaQuery.matches ? "dark" : "light");

      const handler = (e: MediaQueryListEvent) => {
        applyTheme(e.matches ? "dark" : "light");
      };

      mediaQuery.addEventListener("change", handler);
      return () => mediaQuery.removeEventListener("change", handler);
    } else {
      applyTheme(theme);
    }
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, resolvedTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}
