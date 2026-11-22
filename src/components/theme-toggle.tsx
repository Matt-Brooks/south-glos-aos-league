"use client";

import { useEffect, useSyncExternalStore } from "react";
import { THEME_KEY, isDarkTheme, parseTheme, type ThemeChoice } from "@/lib/theme";

const EVENT = "theme-change";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

function readChoice(): ThemeChoice {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return "system";
  }
}

function apply(choice: ThemeChoice) {
  const dark = isDarkTheme(choice, matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.classList.toggle("light", !dark);
}

export function ThemeToggle() {
  const choice = useSyncExternalStore(subscribe, readChoice, () => "system" as ThemeChoice);

  useEffect(() => {
    apply(choice);
    const media = matchMedia("(prefers-color-scheme: dark)");
    const follow = () => apply(choice);
    media.addEventListener("change", follow);
    return () => media.removeEventListener("change", follow);
  }, [choice]);

  return (
    <label className="shrink-0 text-xs">
      <span className="sr-only">Colour theme</span>
      <select
        value={choice}
        onChange={(event) => {
          try {
            localStorage.setItem(THEME_KEY, event.target.value);
          } catch {
            // Private browsing can block storage. The choice still applies below.
          }
          apply(parseTheme(event.target.value));
          window.dispatchEvent(new Event(EVENT));
        }}
        className="min-h-9 rounded border border-black/20 bg-background px-2 dark:border-white/25"
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
