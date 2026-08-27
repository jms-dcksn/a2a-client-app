import { describe, expect, it } from "vitest";
import { THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from "./theme";

describe("theme", () => {
  it("applies the stored theme before hydration", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    document.documentElement.classList.remove("dark");

    new Function(THEME_INIT_SCRIPT)();

    expect(document.documentElement).toHaveClass("dark");
  });

  it("falls back to the system preference when nothing is stored", () => {
    localStorage.clear();
    document.documentElement.classList.add("dark");

    // jsdom reports prefers-color-scheme: dark as false.
    new Function(THEME_INIT_SCRIPT)();

    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("never throws when storage is unavailable", () => {
    const original = localStorage.getItem;
    localStorage.getItem = () => {
      throw new Error("blocked");
    };

    expect(() => new Function(THEME_INIT_SCRIPT)()).not.toThrow();

    localStorage.getItem = original;
  });
});
