/**
 * Annotation Bridge - Shared Utilities
 * Used by content.js (content_scripts array) and background.js (importScripts).
 * Exposes everything under self.AnnotationBridge namespace.
 */

(function () {
  const DEFAULT_PORT = 24242;
  const QUEUE_KEY = "annotationQueue";
  const MAX_QUEUE_LENGTH = 200;
  const LAST_ANNOTATION_KEY = "lastAnnotation";

  function getStoredPort() {
    return new Promise((resolve) => {
      if (!chrome?.storage?.local) {
        resolve(DEFAULT_PORT);
        return;
      }
      chrome.storage.local.get(["serverPort"], (result) => {
        const port = Number(result.serverPort);
        resolve(Number.isFinite(port) ? port : DEFAULT_PORT);
      });
    });
  }

  function getStoredQueue() {
    return new Promise((resolve) => {
      if (!chrome?.storage?.local) {
        resolve([]);
        return;
      }
      chrome.storage.local.get([QUEUE_KEY], (result) => {
        const queue = Array.isArray(result[QUEUE_KEY]) ? result[QUEUE_KEY] : [];
        resolve(queue);
      });
    });
  }

  function setStoredQueue(queue) {
    return new Promise((resolve) => {
      if (!chrome?.storage?.local) {
        resolve();
        return;
      }
      const trimmed = queue.slice(-MAX_QUEUE_LENGTH);
      chrome.storage.local.set({ [QUEUE_KEY]: trimmed }, () => resolve());
    });
  }

  function sendPayload(payload, port) {
    const serverUrl = `http://127.0.0.1:${port}/annotate`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

    return fetch(serverUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
      .then((response) => {
        clearTimeout(timeout);
        return response.ok;
      })
      .catch(() => {
        clearTimeout(timeout);
        return false;
      });
  }

  function storeLastAnnotation(text, title) {
    if (!chrome?.storage?.local) return;
    chrome.storage.local.set({
      [LAST_ANNOTATION_KEY]: {
        text: text.slice(0, 200),
        title: title,
        timestamp: Date.now(),
      },
    });
  }

  self.AnnotationBridge = {
    DEFAULT_PORT,
    QUEUE_KEY,
    MAX_QUEUE_LENGTH,
    LAST_ANNOTATION_KEY,
    getStoredPort,
    getStoredQueue,
    setStoredQueue,
    sendPayload,
    storeLastAnnotation,
  };
})();
