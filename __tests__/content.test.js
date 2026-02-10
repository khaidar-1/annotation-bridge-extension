// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createChromeMock } from "./chrome-mock.js";
import { loadWithShared } from "./helpers.js";

const chromeMock = createChromeMock();
globalThis.chrome = chromeMock;

loadWithShared("content.js");

describe("content.js", () => {
  beforeEach(() => {
    chromeMock._reset({ keepListeners: true });
    vi.restoreAllMocks();
  });

  describe("getStoredPort (via shared.js)", () => {
    it("returns stored port from chrome.storage", async () => {
      chromeMock.storage.local.set({ serverPort: 9999 });
      const port = await getStoredPort();
      expect(port).toBe(9999);
    });

    it("returns DEFAULT_PORT when storage is unavailable", async () => {
      const saved = globalThis.chrome;
      globalThis.chrome = {};
      const port = await getStoredPort();
      expect(port).toBe(24242);
      globalThis.chrome = saved;
    });

    it("returns DEFAULT_PORT for non-finite stored values", async () => {
      chromeMock.storage.local.set({ serverPort: "garbage" });
      const port = await getStoredPort();
      expect(port).toBe(24242);
    });
  });

  describe("showToast", () => {
    afterEach(() => {
      document.body.innerHTML = "";
    });

    it("creates a fixed-position div with correct colors", () => {
      showToast("success msg", false);
      const toast = document.body.lastElementChild;
      expect(toast.textContent).toBe("success msg");
      expect(toast.style.position).toBe("fixed");
      expect(toast.style.backgroundColor).toBe("rgb(39, 174, 96)");

      document.body.innerHTML = "";

      showToast("error msg", true);
      const errToast = document.body.lastElementChild;
      expect(errToast.style.backgroundColor).toBe("rgb(192, 57, 43)");
    });

    it("removes toast after TOAST_DURATION", () => {
      vi.useFakeTimers();
      showToast("temp", false);
      expect(document.body.children.length).toBe(1);

      // Advance past TOAST_DURATION (3000ms) + fade (300ms)
      vi.advanceTimersByTime(3300);
      expect(document.body.children.length).toBe(0);
      vi.useRealTimers();
    });

    it("replaces previous toast instead of stacking", () => {
      showToast("first", false);
      showToast("second", false);
      // Only one toast should be in the DOM
      const toasts = document.querySelectorAll("div[style]");
      const visibleToasts = Array.from(toasts).filter(
        (t) => t.style.position === "fixed"
      );
      expect(visibleToasts.length).toBe(1);
      expect(visibleToasts[0].textContent).toBe("second");
    });
  });

  describe("captureAnnotation", () => {
    afterEach(() => {
      document.body.innerHTML = "";
    });

    it("shows error toast when no text selected", async () => {
      vi.spyOn(window, "getSelection").mockReturnValue({
        toString: () => "",
      });
      await captureAnnotation();
      const toast = document.body.lastElementChild;
      expect(toast.textContent).toBe("No text selected");
      expect(toast.style.backgroundColor).toBe("rgb(192, 57, 43)");
    });

    it("sends POST to server with correct payload shape", async () => {
      vi.spyOn(window, "getSelection").mockReturnValue({
        toString: () => "selected text",
        rangeCount: 0,
      });
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
      });

      await captureAnnotation();

      expect(fetchSpy).toHaveBeenCalledOnce();
      const [url, opts] = fetchSpy.mock.calls[0];
      expect(url).toContain("/annotate");
      expect(opts.method).toBe("POST");

      const body = JSON.parse(opts.body);
      expect(body).toHaveProperty("url");
      expect(body).toHaveProperty("title");
      expect(body).toHaveProperty("text", "selected text");
      expect(body).toHaveProperty("note", "");
      expect(body).toHaveProperty("timestamp");
    });

    it("shows success toast on 200 response", async () => {
      vi.spyOn(window, "getSelection").mockReturnValue({
        toString: () => "some text",
        rangeCount: 0,
      });
      vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true });

      await captureAnnotation();

      const toast = document.body.lastElementChild;
      expect(toast.textContent).toBe("Annotation saved");
      expect(toast.style.backgroundColor).toBe("rgb(39, 174, 96)");
    });

    it("queues on server failure", async () => {
      vi.spyOn(window, "getSelection").mockReturnValue({
        toString: () => "some text",
        rangeCount: 0,
      });
      vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: false });

      await captureAnnotation();

      const queue = chromeMock._store().annotationQueue;
      expect(Array.isArray(queue)).toBe(true);
      expect(queue.length).toBe(1);
      expect(queue[0].text).toBe("some text");

      const toast = document.body.lastElementChild;
      expect(toast.textContent).toContain("queued");
    });

    it("stores lastAnnotation after capture", async () => {
      vi.spyOn(window, "getSelection").mockReturnValue({
        toString: () => "annotated text",
        rangeCount: 0,
      });
      vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true });

      await captureAnnotation();

      const la = chromeMock._store().lastAnnotation;
      expect(la).toBeDefined();
      expect(la.text).toContain("annotated text");
      expect(la.timestamp).toBeTypeOf("number");
    });

    it("flushes queued annotations after a success", async () => {
      chromeMock.storage.local.set({
        annotationQueue: [{ text: "queued", url: "https://q", title: "Q" }],
      });
      vi.spyOn(window, "getSelection").mockReturnValue({
        toString: () => "some text",
        rangeCount: 0,
      });
      vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true });

      await captureAnnotation();

      const queue = chromeMock._store().annotationQueue;
      expect(queue.length).toBe(0);
    });
  });

  describe("Alt+A keydown", () => {
    afterEach(() => {
      document.body.innerHTML = "";
    });

    it("triggers captureAnnotation", async () => {
      vi.spyOn(window, "getSelection").mockReturnValue({
        toString: () => "",
        rangeCount: 0,
      });

      const event = new KeyboardEvent("keydown", {
        key: "a",
        altKey: true,
        cancelable: true,
      });
      document.dispatchEvent(event);

      // Wait for async captureAnnotation to run
      await vi.waitFor(() => {
        expect(document.body.children.length).toBeGreaterThan(0);
      });

      const toast = document.body.lastElementChild;
      expect(toast.textContent).toBe("No text selected");
    });
  });

  describe("message listener", () => {
    afterEach(() => {
      document.body.innerHTML = "";
    });

    it("calls captureAnnotation on { action: 'capture' } message", async () => {
      vi.spyOn(window, "getSelection").mockReturnValue({
        toString: () => "msg text",
        rangeCount: 0,
      });
      vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true });

      // Simulate receiving a message from background
      chromeMock.runtime.sendMessage({ action: "capture" });

      await vi.waitFor(() => {
        expect(document.body.children.length).toBeGreaterThan(0);
      });

      const toast = document.body.lastElementChild;
      expect(toast.textContent).toBe("Annotation saved");
    });
  });

  describe("highlightRange", () => {
    afterEach(() => {
      document.body.innerHTML = "";
    });

    it("wraps a simple text selection in a mark element", () => {
      document.body.innerHTML = "<p>Hello world</p>";
      const textNode = document.querySelector("p").firstChild;
      const range = document.createRange();
      range.setStart(textNode, 6);
      range.setEnd(textNode, 11);

      highlightRange(range);

      const mark = document.querySelector(".annotation-bridge-highlight");
      expect(mark).not.toBeNull();
      expect(mark.textContent).toBe("world");
    });
  });
});
