/**
 * Annotation Bridge - Background Service Worker
 * Handles offline queue flush, context menu, and badge count.
 * Depends on shared.js loaded via importScripts.
 */

if (typeof importScripts === "function") importScripts("shared.js");

const { getStoredPort, getStoredQueue, setStoredQueue, sendPayload, QUEUE_KEY } =
  self.AnnotationBridge;

const RETRY_ALARM = "annotationQueueFlush";
const RETRY_MINUTES = 1;

// --- Badge ---
async function updateBadge() {
  const queue = await getStoredQueue();
  const count = queue.length;
  if (chrome?.action?.setBadgeText) {
    chrome.action.setBadgeText({ text: count > 0 ? String(count) : "" });
    chrome.action.setBadgeBackgroundColor({ color: "#c0392b" });
  }
}

// --- Queue flush ---
async function flushQueue() {
  const queue = await getStoredQueue();
  if (!queue.length) return;

  const port = await getStoredPort();
  const remaining = [];

  for (const payload of queue) {
    const ok = await sendPayload(payload, port);
    if (!ok) {
      remaining.push(payload);
    }
  }

  await setStoredQueue(remaining);
  await updateBadge();
}

// --- Alarm setup ---
function ensureAlarm() {
  if (!chrome?.alarms) return;
  chrome.alarms.create(RETRY_ALARM, { periodInMinutes: RETRY_MINUTES });
}

// --- Context menu ---
function createContextMenu() {
  if (!chrome?.contextMenus) return;
  chrome.contextMenus.create({
    id: "annotation-bridge-capture",
    title: "Save to Annotation Bridge",
    contexts: ["selection"],
  });
}

// --- Event listeners ---
if (chrome?.runtime?.onInstalled) {
  chrome.runtime.onInstalled.addListener(() => {
    ensureAlarm();
    createContextMenu();
    updateBadge();
  });
}

if (chrome?.runtime?.onStartup) {
  chrome.runtime.onStartup.addListener(() => {
    ensureAlarm();
    updateBadge();
  });
}

if (chrome?.alarms?.onAlarm) {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === RETRY_ALARM) {
      void flushQueue();
    }
  });
}

if (chrome?.contextMenus?.onClicked) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === "annotation-bridge-capture" && tab?.id) {
      chrome.tabs.sendMessage(tab.id, { action: "capture" });
    }
  });
}

// Listen for badge update requests from content scripts
if (chrome?.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.action === "updateBadge") {
      updateBadge();
    }
    if (msg?.action === "flushQueue") {
      flushQueue().then(() => sendResponse({ ok: true }));
      return true; // async response
    }
  });
}

ensureAlarm();
updateBadge();
