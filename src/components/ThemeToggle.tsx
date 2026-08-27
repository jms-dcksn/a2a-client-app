"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { THEME_STORAGE_KEY } from "@/lib/theme";

/**
 * The current theme lives on `document.documentElement` as the `dark` class,
 * set before hydration by the inline script in the root layout. This component
 * holds no state: the icons are swapped by the `dark:` variant, so there is no
 * server/client mismatch and no flash of the wrong theme.
 */
export function ThemeToggle() {
  function toggle(): void {
    const root = document.documentElement;
    const next = root.classList.contains("dark") ? "light" : "dark";

    root.classList.toggle("dark", next === "dark");

    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Persistence is best effort; storage can be blocked.
    }
  }

  return (
    <button
      aria-label="Toggle theme"
      className="rounded-md p-2 hover:bg-accent"
      onClick={toggle}
      type="button"
    >
      <MoonIcon aria-hidden="true" className="h-4 w-4 dark:hidden" />
      <SunIcon aria-hidden="true" className="hidden h-4 w-4 dark:block" />
    </button>
  );
}
