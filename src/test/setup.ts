import "@testing-library/jest-dom/vitest";

// Node 26 defines an experimental `localStorage` global that is unavailable
// unless `--localstorage-file` is passed. It shadows the jsdom implementation,
// so tests see `undefined`. Install a spec-compliant in-memory Storage instead.
function createStorage(): Storage {
  let entries = new Map<string, string>();

  return {
    get length() {
      return entries.size;
    },
    clear() {
      entries = new Map();
    },
    getItem(key: string) {
      const value = entries.get(String(key));
      return value === undefined ? null : value;
    },
    key(index: number) {
      return [...entries.keys()][index] ?? null;
    },
    removeItem(key: string) {
      entries.delete(String(key));
    },
    setItem(key: string, value: string) {
      entries.set(String(key), String(value));
    },
  } satisfies Storage;
}

for (const name of ["localStorage", "sessionStorage"] as const) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value: createStorage(),
  });
}

// jsdom does not implement either of these. AI Elements' sticky-scroll
// conversation view needs both.
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
}

for (const method of ["scrollTo", "scrollIntoView"] as const) {
  if (typeof Element.prototype[method] === "undefined") {
    Object.defineProperty(Element.prototype, method, {
      configurable: true,
      writable: true,
      value: () => {},
    });
  }
}
