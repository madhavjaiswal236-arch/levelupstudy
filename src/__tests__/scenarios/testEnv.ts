import { vi } from "vitest";

export interface MemoryStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  clear: () => void;
  key: (index: number) => string | null;
  readonly length: number;
  dump: () => Record<string, string>;
}

export function createMemoryStorage(initial: Record<string, string> = {}): MemoryStorage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(String(k), String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
    dump: () => Object.fromEntries(store.entries()),
  };
}

export function installBrowserGlobals(options?: {
  localStorage?: MemoryStorage;
  sessionStorage?: MemoryStorage;
}) {
  const ls = options?.localStorage ?? createMemoryStorage();
  const ss = options?.sessionStorage ?? createMemoryStorage();
  const prevWindow = (globalThis as any).window;
  const prevLs = (globalThis as any).localStorage;
  const prevSs = (globalThis as any).sessionStorage;

  const mockWindow = {
    localStorage: ls,
    sessionStorage: ss,
    location: { origin: "https://levelupstudy.vercel.app", href: "https://levelupstudy.vercel.app/" },
    dispatchEvent: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    crypto: globalThis.crypto,
  };

  Object.defineProperty(globalThis, "window", { value: mockWindow, configurable: true, writable: true });
  Object.defineProperty(globalThis, "localStorage", { value: ls, configurable: true, writable: true });
  Object.defineProperty(globalThis, "sessionStorage", { value: ss, configurable: true, writable: true });

  return {
    localStorage: ls,
    sessionStorage: ss,
    window: mockWindow,
    restore: () => {
      if (prevWindow === undefined) delete (globalThis as any).window;
      else Object.defineProperty(globalThis, "window", { value: prevWindow, configurable: true, writable: true });
      if (prevLs === undefined) delete (globalThis as any).localStorage;
      else Object.defineProperty(globalThis, "localStorage", { value: prevLs, configurable: true, writable: true });
      if (prevSs === undefined) delete (globalThis as any).sessionStorage;
      else Object.defineProperty(globalThis, "sessionStorage", { value: prevSs, configurable: true, writable: true });
    },
  };
}

export function createBaseSyllabus() {
  const mk = (name: string, tier: string) => ({
    name,
    tier,
    accuracy: 0,
    pyq: 0,
    confidence: "Not Started",
    status: "gray",
    lectures: 8,
    backlog: 0,
    mastery: 0,
    lastLectureNumber: 0,
  });
  return {
    Physics: [
      mk("Laws of Motion", "S"),
      mk("Thermodynamics", "S"),
      mk("Motion in a Straight Line", "A"),
      mk("Optics", "A"),
    ],
    Chemistry: [
      mk("Thermodynamics", "S"),
      mk("Chemical Bonding and Molecular Structure", "S"),
      mk("Equilibrium", "S"),
    ],
    Mathematics: [
      mk("Quadratic Equations", "S"),
      mk("Conic Sections", "S"),
      mk("Probability", "A"),
    ],
  };
}
