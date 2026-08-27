export const THEME_STORAGE_KEY = "a2a-client-theme";

/**
 * Runs before hydration so the correct theme is painted on the first frame.
 * Kept as a string because it is injected as an inline script in the layout.
 */
export const THEME_INIT_SCRIPT = `
try {
  var stored = localStorage.getItem("${THEME_STORAGE_KEY}");
  var dark = stored === "dark" ||
    (!stored && !!window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
} catch (error) {}
`.trim();
