// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach } from "vitest";
import { createChromeMock } from "./chrome-mock.js";
import { loadScript } from "./helpers.js";

const chromeMock = createChromeMock();
globalThis.chrome = chromeMock;

// Set up minimal popup DOM before loading popup.js (its IIFE runs on load)
document.body.innerHTML = `
  <div class="dot" id="statusDot"></div>
  <span id="statusText">Checking...</span>
  <input id="portInput" type="number" />
  <button id="savePort">Save</button>
  <span class="queue-status" id="queueStatus">Queue empty</span>
  <button class="flush-btn" id="flushBtn" disabled>Flush Now</button>
  <div id="lastAnnotationSection" style="display: none;">
    <div id="laTitle"></div>
    <div id="laText"></div>
    <div id="laTime"></div>
  </div>
`;

// Mock fetch before loading so the init() health check doesn't hit the network
vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no server"));

loadScript("popup.js");

describe("popup.js", () => {
  beforeEach(() => {
    chromeMock._reset();
    vi.restoreAllMocks();
  });

  describe("getStoredPort", () => {
    it("returns stored port", async () => {
      chromeMock.storage.local.set({ serverPort: 5555 });
      const port = await getStoredPort();
      expect(port).toBe(5555);
    });

    it("returns default when no stored value", async () => {
      const port = await getStoredPort();
      expect(port).toBe(24242);
    });
  });

  describe("setStoredPort", () => {
    it("persists port to chrome.storage", async () => {
      await setStoredPort(7777);
      expect(chromeMock._store().serverPort).toBe(7777);
    });
  });

  describe("checkHealth", () => {
    it("sets connected dot + text on 200 response", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true });

      await checkHealth();

      const dot = document.getElementById("statusDot");
      const text = document.getElementById("statusText");
      expect(dot.className).toBe("dot connected");
      expect(text.textContent).toBe("Connected to desktop app");
    });

    it("sets disconnected dot + text on fetch failure", async () => {
      vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("fail"));

      await checkHealth();

      const dot = document.getElementById("statusDot");
      const text = document.getElementById("statusText");
      expect(dot.className).toBe("dot disconnected");
      expect(text.textContent).toBe("Desktop app not running");
    });
  });

  describe("updateQueueDisplay", () => {
    it("shows queue count when annotations are queued", async () => {
      chromeMock.storage.local.set({
        annotationQueue: [
          { text: "a" },
          { text: "b" },
          { text: "c" },
        ],
      });

      await updateQueueDisplay();

      const status = document.getElementById("queueStatus");
      expect(status.textContent).toBe("3 annotations queued");

      const btn = document.getElementById("flushBtn");
      expect(btn.disabled).toBe(false);
    });

    it("shows singular when 1 annotation queued", async () => {
      chromeMock.storage.local.set({
        annotationQueue: [{ text: "a" }],
      });

      await updateQueueDisplay();

      const status = document.getElementById("queueStatus");
      expect(status.textContent).toBe("1 annotation queued");
    });

    it("shows empty state when queue is empty", async () => {
      chromeMock.storage.local.set({ annotationQueue: [] });

      await updateQueueDisplay();

      const status = document.getElementById("queueStatus");
      expect(status.textContent).toBe("Queue empty");

      const btn = document.getElementById("flushBtn");
      expect(btn.disabled).toBe(true);
    });
  });

  describe("showLastAnnotation", () => {
    it("shows last annotation when data exists", async () => {
      chromeMock.storage.local.set({
        lastAnnotation: {
          text: "Some captured text",
          title: "Test Page",
          timestamp: Date.now() - 120000, // 2 minutes ago
        },
      });

      await showLastAnnotation();

      const section = document.getElementById("lastAnnotationSection");
      expect(section.style.display).toBe("block");
      expect(document.getElementById("laTitle").textContent).toBe("Test Page");
      expect(document.getElementById("laText").textContent).toBe(
        "Some captured text"
      );
      expect(document.getElementById("laTime").textContent).toBe("2m ago");
    });

    it("hides section when no last annotation", async () => {
      await showLastAnnotation();

      const section = document.getElementById("lastAnnotationSection");
      expect(section.style.display).toBe("none");
    });
  });

  describe("formatTimeAgo", () => {
    it("returns 'Just now' for recent timestamps", () => {
      expect(formatTimeAgo(Date.now() - 5000)).toBe("Just now");
    });

    it("returns minutes for timestamps under an hour", () => {
      expect(formatTimeAgo(Date.now() - 300000)).toBe("5m ago");
    });

    it("returns hours for timestamps under a day", () => {
      expect(formatTimeAgo(Date.now() - 7200000)).toBe("2h ago");
    });

    it("returns days for older timestamps", () => {
      expect(formatTimeAgo(Date.now() - 172800000)).toBe("2d ago");
    });
  });
});
