import { afterEach, describe, expect, it, vi } from "vitest";
import { saveUserDataToCloud, deleteUserAccountAndCloudData } from "./firebase";
import { isOwnedCalendarEvent } from "./calendar";
import { bindStorageNamespace, profileSessionKey } from "./utils";
import { getStoredGeminiApiKey, resetAiMentorSession, saveGeminiApiKey } from "./ai/aiConfigStore";
import { mergeTaskArrays, reconcileState } from "./sync/reconciliation";

const mock = vi.hoisted(() => ({
  user: { uid: "owner123", delete: vi.fn(async () => {}) },
  set: vi.fn(async () => {}),
}));
vi.mock("firebase/auth", async importOriginal => ({
  ...await importOriginal<typeof import("firebase/auth")>(),
  getAuth: () => ({ currentUser: mock.user }),
}));
vi.mock("firebase/firestore", async importOriginal => ({
  ...await importOriginal<typeof import("firebase/firestore")>(),
  getFirestore: () => ({}),
  doc: (_db: unknown, path: string, uid: string) => path + "/" + uid,
  setDoc: mock.set,
  deleteDoc: vi.fn(async () => {}),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  mock.user.uid = "owner123";
  bindStorageNamespace("guest");
  resetAiMentorSession();
});

describe("Release safety", () => {
  it("settles every debounced promise when an immediate write supersedes it", async () => {
    const first = saveUserDataToCloud("owner123", { xp: 5, localStorageDump: { unrelated: "hidden" } });
    const next = saveUserDataToCloud("owner123", { xp: 10 });
    const last = saveUserDataToCloud("owner123", { level: 2 }, true);
    expect(await Promise.all([first, next, last])).toEqual([true, true, true]);
    expect(mock.set).toHaveBeenCalledTimes(1);
    const payload = (mock.set.mock.calls[0] as unknown[])[1];
    expect(payload).toMatchObject({ xp: 10, level: 2 });
    expect(payload).not.toHaveProperty("localStorageDump");
  });

  it("does not write a pending batch after the user changes", async () => {
    vi.useFakeTimers();
    const write = saveUserDataToCloud("owner123", { xp: 100 });
    mock.user.uid = "other123";
    await vi.advanceTimersByTimeAsync(500);
    expect(await write).toBe(false);
    expect(mock.set).not.toHaveBeenCalled();
  });

  it("refuses an oversized multibyte snapshot and allows a smaller retry", async () => {
    expect(await saveUserDataToCloud("owner123", { history: ["界".repeat(310000)] }, true)).toBe(false);
    expect(mock.set).not.toHaveBeenCalled();
    expect(await saveUserDataToCloud("owner123", { history: [] }, true)).toBe(true);
  });

  it("prevents a failed identity deletion from recreating the removed cloud document", async () => {
    const stored = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      setItem: (key: string, value: string) => stored.set(key, value),
      getItem: (key: string) => stored.get(key),
      removeItem: (key: string) => stored.delete(key),
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    mock.user.delete.mockRejectedValueOnce(new Error("offline"));
    expect(await deleteUserAccountAndCloudData({ requireReauth: false })).toBe(false);
    expect(stored.get("levelup:owner123:pending-deletion")).toBe("true");
    expect(await saveUserDataToCloud("owner123", { xp: 1 }, true)).toBe(false);
    expect(mock.set).not.toHaveBeenCalled();
  });

  it("requires a managed event, matching task and plan, and live status", () => {
    const owner = { id: 0, backlogPlanId: "plan1" };
    const event = { id: "ev", extendedProperties: { private: {
      levelupManaged: "true", levelupTaskId: "0", levelupPlanId: "plan1",
    } } };
    expect(isOwnedCalendarEvent(event, owner)).toBe(true);
    expect(isOwnedCalendarEvent({ id: "ev" }, owner)).toBe(false);
    expect(isOwnedCalendarEvent(event, { ...owner, id: 1 })).toBe(false);
    expect(isOwnedCalendarEvent(event, { ...owner, backlogPlanId: "other" })).toBe(false);
    expect(isOwnedCalendarEvent({ ...event, status: "cancelled" }, owner)).toBe(false);
    expect(isOwnedCalendarEvent({ ...event, eventType: "birthday" }, owner)).toBe(false);
  });

  it("isolates guest, signed-in keys and timers across account changes while persisting per profile", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
      },
      dispatchEvent: () => true,
    });
    const keys = new Set<string>();
    for (const uid of ["guest", "owner123", "other123"]) {
      bindStorageNamespace(uid);
      expect(getStoredGeminiApiKey()).toBe("");
      keys.add(profileSessionKey("timer:0"));
      saveGeminiApiKey(`key-for-${uid}-123456789012345`);
      expect(getStoredGeminiApiKey()).toBe(`key-for-${uid}-123456789012345`);
    }
    bindStorageNamespace("guest");
    expect(getStoredGeminiApiKey()).toBe("key-for-guest-123456789012345");
    bindStorageNamespace("owner123");
    expect(getStoredGeminiApiKey()).toBe("key-for-owner123-123456789012345");
    // Simulate reload by resetting in-memory session cache; persisted scoped key must come back
    resetAiMentorSession();
    expect(getStoredGeminiApiKey()).toBe("key-for-owner123-123456789012345");
    expect(keys.size).toBe(3);
  });

  it("keeps affirmative progress when the remote device only changed a title", () => {
    const done = { xpReward: 10, type: "Lecture" as const, id: 1, text: "A", completed: true, completedAt: 1, updatedAt: 1 };
    const edit = { xpReward: 10, type: "Lecture" as const, id: 1, text: "B", completed: false, updatedAt: 2 };
    expect(mergeTaskArrays([edit], [done], true)[0].completed).toBe(true);
    const { mergedState } = reconcileState({ habits: [], lastSyncTimestamp: 5, xp: 2 },
      { habits: [{ id: "h", name: "Study", completedDays: [] }], lastSyncTimestamp: 1, xp: 1 });
    expect(mergedState.habits).toHaveLength(1);
  });
});
