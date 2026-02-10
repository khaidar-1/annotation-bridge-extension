import { describe, it, expect, vi, beforeEach } from "vitest";
import { createChromeMock } from "./chrome-mock.js";
import { loadScript } from "./helpers.js";

const chromeMock = createChromeMock();
globalThis.chrome = chromeMock;

// shared.js assigns to `self.AnnotationBridge` — ensure `self` exists in Node/vm
if (typeof self === "undefined") globalThis.self = globalThis;

// background.js calls importScripts("shared.js") — mock it to load shared.js via our helper
globalThis.importScripts = (filename) => loadScript(filename);

loadScript("background.js");

describe("background.js", () => {
  beforeEach(() => {
    chromeMock._reset({ keepListeners: true });
    vi.restoreAllMocks();
  });

  it("creates a retry alarm on install", () => {
    chromeMock.runtime._fireInstalled();
    const alarms = chromeMock.alarms._created();
    expect(alarms.length).toBeGreaterThan(0);
    expect(alarms[alarms.length - 1].name).toBe("annotationQueueFlush");
  });

  it("creates context menu on install", () => {
    chromeMock._reset({ keepListeners: true });
    chromeMock.runtime._fireInstalled();
    const menus = chromeMock.contextMenus._created();
    expect(menus.length).toBeGreaterThan(0);
    expect(menus[menus.length - 1].id).toBe("annotation-bridge-capture");
    expect(menus[menus.length - 1].contexts).toContain("selection");
  });

  it("flushes queued annotations on alarm", async () => {
    chromeMock.storage.local.set({
      annotationQueue: [{ text: "queued", url: "https://q", title: "Q" }],
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true });

    chromeMock.alarms._fire("annotationQueueFlush");

    await vi.waitFor(() => {
      const queue = chromeMock._store().annotationQueue;
      expect(queue.length).toBe(0);
    });
  });

  it("updates badge when queue has items", async () => {
    chromeMock.storage.local.set({
      annotationQueue: [
        { text: "a", url: "https://a", title: "A" },
        { text: "b", url: "https://b", title: "B" },
      ],
    });

    // Trigger badge update via message
    chromeMock.runtime.sendMessage({ action: "updateBadge" });

    await vi.waitFor(() => {
      expect(chromeMock.action._getBadgeText()).toBe("2");
    });
  });

  it("clears badge when queue is empty", async () => {
    chromeMock.storage.local.set({ annotationQueue: [] });

    chromeMock.runtime.sendMessage({ action: "updateBadge" });

    await vi.waitFor(() => {
      expect(chromeMock.action._getBadgeText()).toBe("");
    });
  });

  it("sends capture message to tab on context menu click", () => {
    chromeMock.contextMenus._click("annotation-bridge-capture", { id: 42 });
    expect(chromeMock.tabs._sentMessages.length).toBe(1);
    expect(chromeMock.tabs._sentMessages[0]).toEqual({
      tabId: 42,
      msg: { action: "capture" },
    });
  });
});
