/**
 * Annotation Bridge - Content Script
 * Captures text selections via Alt+A / context menu and sends to the desktop app.
 * Depends on shared.js being loaded first (via manifest content_scripts array).
 */

const TOAST_DURATION = 3000;

// --- Shared imports via namespace ---
const {
  getStoredPort,
  getStoredQueue,
  setStoredQueue,
  sendPayload,
  storeLastAnnotation,
  DEFAULT_PORT,
  QUEUE_KEY,
  MAX_QUEUE_LENGTH,
} = self.AnnotationBridge;

// --- Toast (single-toast, no stacking) ---
let currentToast = null;

function showToast(message, isError) {
  // Remove previous toast immediately
  if (currentToast && currentToast.parentNode) {
    currentToast.remove();
  }

  const el = document.createElement("div");
  el.textContent = message;
  Object.assign(el.style, {
    position: "fixed",
    bottom: "20px",
    right: "20px",
    padding: "12px 20px",
    borderRadius: "8px",
    color: "#fff",
    backgroundColor: isError ? "#c0392b" : "#27ae60",
    fontSize: "14px",
    fontFamily: "system-ui, sans-serif",
    zIndex: "2147483647",
    boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
    transition: "opacity 0.3s",
    opacity: "1",
  });
  document.body.appendChild(el);
  currentToast = el;

  setTimeout(() => {
    el.style.opacity = "0";
    setTimeout(() => {
      if (el.parentNode) el.remove();
      if (currentToast === el) currentToast = null;
    }, 300);
  }, TOAST_DURATION);
}

// --- Page Highlights ---
const highlights = new Set();

function highlightRange(range) {
  try {
    // Simple case: range within a single text node
    const mark = document.createElement("mark");
    mark.className = "annotation-bridge-highlight";
    range.surroundContents(mark);
    highlights.add(mark);
    return;
  } catch {
    // Cross-element selection: walk text nodes and wrap each segment
  }

  const startContainer = range.startContainer;
  const endContainer = range.endContainer;
  const startOffset = range.startOffset;
  const endOffset = range.endOffset;

  // Collect text nodes within the range
  const walker = document.createTreeWalker(
    range.commonAncestorContainer,
    NodeFilter.SHOW_TEXT,
    null,
  );
  const textNodes = [];
  let inRange = false;

  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node === startContainer) inRange = true;
    if (inRange) textNodes.push(node);
    if (node === endContainer) break;
  }

  for (const node of textNodes) {
    const mark = document.createElement("mark");
    mark.className = "annotation-bridge-highlight";

    let sliceStart = 0;
    let sliceEnd = node.textContent.length;

    if (node === startContainer) sliceStart = startOffset;
    if (node === endContainer) sliceEnd = endOffset;

    if (sliceStart === 0 && sliceEnd === node.textContent.length) {
      // Wrap the whole text node
      node.parentNode.insertBefore(mark, node);
      mark.appendChild(node);
    } else {
      // Split and wrap just the selected portion
      const selectedText = node.textContent.slice(sliceStart, sliceEnd);
      const before = node.textContent.slice(0, sliceStart);
      const after = node.textContent.slice(sliceEnd);

      const frag = document.createDocumentFragment();
      if (before) frag.appendChild(document.createTextNode(before));
      mark.textContent = selectedText;
      frag.appendChild(mark);
      if (after) frag.appendChild(document.createTextNode(after));

      node.parentNode.replaceChild(frag, node);
    }
    highlights.add(mark);
  }
}

// Inject highlight styles once
(function injectHighlightStyles() {
  if (document.getElementById("annotation-bridge-styles")) return;
  const style = document.createElement("style");
  style.id = "annotation-bridge-styles";
  style.textContent = `.annotation-bridge-highlight { background: rgba(255, 213, 79, 0.4); border-radius: 2px; }`;
  (document.head || document.documentElement).appendChild(style);
})();

// --- Queue helpers ---
async function enqueueAnnotation(payload) {
  const queue = await getStoredQueue();
  queue.push(payload);
  await setStoredQueue(queue);
  return queue.length;
}

async function flushQueue() {
  const queue = await getStoredQueue();
  if (!queue.length) return { sent: 0, remaining: 0 };

  const port = await getStoredPort();
  const remaining = [];
  let sent = 0;

  for (const payload of queue) {
    const ok = await sendPayload(payload, port);
    if (ok) {
      sent += 1;
    } else {
      remaining.push(payload);
    }
  }

  await setStoredQueue(remaining);
  // Notify background to update badge
  try {
    chrome.runtime.sendMessage({ action: "updateBadge" });
  } catch {
    // Content script may be orphaned
  }
  return { sent, remaining: remaining.length };
}

// --- Context extraction ---
function extractContext(selection) {
  if (!selection || selection.rangeCount === 0) return "";
  const selected = selection.toString().trim();
  if (!selected) return "";

  const range = selection.getRangeAt(0);
  const container = range.commonAncestorContainer;
  const text = container?.textContent ?? "";
  let index = text.indexOf(selected);

  if (index < 0 && selection.anchorNode?.textContent) {
    const anchorText = selection.anchorNode.textContent;
    index = anchorText.indexOf(selected);
    if (index >= 0) {
      return buildSnippet(anchorText, index, selected.length);
    }
  }

  if (index < 0) return "";
  return buildSnippet(text, index, selected.length);
}

function buildSnippet(text, index, length) {
  const before = 160;
  const after = 200;
  const start = Math.max(0, index - before);
  const end = Math.min(text.length, index + length + after);
  let snippet = text.slice(start, end).trim();
  if (start > 0) snippet = "..." + snippet;
  if (end < text.length) snippet = snippet + "...";
  return snippet;
}

function getMetaContent(selector) {
  const el = document.querySelector(selector);
  return el?.getAttribute("content")?.trim() || "";
}

function extractJsonLdMetadata() {
  const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
  for (const script of scripts) {
    const raw = script.textContent;
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        const graph = item && item["@graph"] ? item["@graph"] : null;
        const candidates = Array.isArray(graph) ? graph : [item];
        for (const entry of candidates) {
          const type = entry ? entry["@type"] : null;
          const types = Array.isArray(type) ? type : [type];
          if (!types.some((t) => typeof t === "string" && /article|newsarticle|blogposting/i.test(t))) {
            continue;
          }
          return entry;
        }
      }
    } catch {
      // Ignore malformed JSON-LD
    }
  }
  return null;
}

function extractMetadata() {
  const jsonLd = extractJsonLdMetadata();

  const canonicalUrl =
    document.querySelector('link[rel="canonical"]')?.getAttribute("href") ||
    jsonLd?.url ||
    (jsonLd?.mainEntityOfPage ? jsonLd.mainEntityOfPage["@id"] : "") ||
    "";

  const articleTitle =
    getMetaContent('meta[property="og:title"]') ||
    getMetaContent('meta[name="title"]') ||
    jsonLd?.headline ||
    document.title ||
    "";

  const siteName =
    getMetaContent('meta[property="og:site_name"]') ||
    getMetaContent('meta[name="application-name"]') ||
    getMetaContent('meta[name="site_name"]') ||
    jsonLd?.publisher?.name ||
    "";

  const authorFromJsonLd = (() => {
    if (!jsonLd?.author) return "";
    if (typeof jsonLd.author === "string") return jsonLd.author;
    if (Array.isArray(jsonLd.author)) {
      const first = jsonLd.author[0];
      if (typeof first === "string") return first;
      return first?.name || "";
    }
    return jsonLd.author?.name || "";
  })();

  const author =
    getMetaContent('meta[name="author"]') ||
    getMetaContent('meta[property="article:author"]') ||
    getMetaContent('meta[name="parsely-author"]') ||
    authorFromJsonLd ||
    "";

  const publishDate =
    getMetaContent('meta[property="article:published_time"]') ||
    getMetaContent('meta[name="pubdate"]') ||
    getMetaContent('meta[name="publish_date"]') ||
    getMetaContent('meta[itemprop="datePublished"]') ||
    jsonLd?.datePublished ||
    "";

  const text = document.body?.innerText || "";
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const readingTime = words > 0 ? `${Math.max(1, Math.round(words / 200))} min` : "";

  return {
    canonicalUrl,
    articleTitle,
    siteName,
    author,
    publishDate,
    readingTime,
  };
}

// --- Main capture function ---
async function captureAnnotation() {
  const selection = window.getSelection();
  const text = selection ? selection.toString().trim() : "";
  if (!text) {
    showToast("No text selected", true);
    return;
  }

  // Capture range for highlighting before selection is cleared
  let selectionRange = null;
  if (selection.rangeCount > 0) {
    selectionRange = selection.getRangeAt(0).cloneRange();
  }

  const context = extractContext(selection);
  const meta = extractMetadata();

  // Find best favicon URL from page
  const faviconLink =
    document.querySelector('link[rel="icon"]') ||
    document.querySelector('link[rel="shortcut icon"]') ||
    document.querySelector('link[rel*="icon"]');
  let favicon = "";
  try {
    const href = faviconLink?.getAttribute("href") || "/favicon.ico";
    favicon = new URL(href, window.location.origin).href;
  } catch {
    favicon = "";
  }

  const payload = {
    url: window.location.href,
    title: document.title,
    canonicalUrl: meta.canonicalUrl,
    articleTitle: meta.articleTitle,
    siteName: meta.siteName,
    author: meta.author,
    publishDate: meta.publishDate,
    readingTime: meta.readingTime,
    text: text,
    note: "",
    context: context,
    favicon: favicon,
    timestamp: new Date().toISOString().replace("T", " ").slice(0, 19),
  };

  try {
    const port = await getStoredPort();
    const ok = await sendPayload(payload, port);

    if (ok) {
      showToast("Annotation saved", false);
      // Highlight the captured text on the page
      if (selectionRange) {
        try { highlightRange(selectionRange); } catch { /* non-critical */ }
      }
      storeLastAnnotation(text, document.title);
      await flushQueue();
    } else {
      const queued = await enqueueAnnotation(payload);
      showToast(`Server offline — queued (${queued})`, true);
      // Still highlight even when queued
      if (selectionRange) {
        try { highlightRange(selectionRange); } catch { /* non-critical */ }
      }
      storeLastAnnotation(text, document.title);
      // Notify background to update badge
      try {
        chrome.runtime.sendMessage({ action: "updateBadge" });
      } catch {
        // Content script may be orphaned
      }
    }
  } catch (err) {
    // Fallback: copy to clipboard
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      showToast("Server offline — copied to clipboard", true);
    } catch {
      showToast("Server offline — could not copy to clipboard", true);
    }
  }
}

// --- Alt+A hotkey ---
document.addEventListener("keydown", function (e) {
  if (e.altKey && e.key === "a") {
    e.preventDefault();
    captureAnnotation();
  }
});

// --- Message listener for context menu / external triggers ---
if (chrome?.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.action === "capture") {
      captureAnnotation();
    }
  });
}
