const DEFAULT_PORT = 24242;
const QUEUE_KEY = "annotationQueue";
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

function setStoredPort(port) {
  return new Promise((resolve) => {
    if (!chrome?.storage?.local) {
      resolve();
      return;
    }
    chrome.storage.local.set({ serverPort: port }, () => resolve());
  });
}

async function checkHealth() {
  const dot = document.getElementById("statusDot");
  const text = document.getElementById("statusText");
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    const port = await getStoredPort();
    const resp = await fetch(`http://127.0.0.1:${port}/health`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (resp.ok) {
      dot.className = "dot connected";
      text.textContent = "Connected to desktop app";
    } else {
      dot.className = "dot disconnected";
      text.textContent = "Server error";
    }
  } catch {
    dot.className = "dot disconnected";
    text.textContent = "Desktop app not running";
  }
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

async function updateQueueDisplay() {
  const queueStatus = document.getElementById("queueStatus");
  const flushBtn = document.getElementById("flushBtn");
  if (!queueStatus || !flushBtn) return;

  const queue = await getStoredQueue();
  const count = queue.length;

  if (count > 0) {
    queueStatus.textContent = `${count} annotation${count !== 1 ? "s" : ""} queued`;
    flushBtn.disabled = false;
  } else {
    queueStatus.textContent = "Queue empty";
    flushBtn.disabled = true;
  }
}

async function showLastAnnotation() {
  const section = document.getElementById("lastAnnotationSection");
  if (!section || !chrome?.storage?.local) return;

  return new Promise((resolve) => {
    chrome.storage.local.get([LAST_ANNOTATION_KEY], (result) => {
      const la = result[LAST_ANNOTATION_KEY];
      if (!la || !la.text) {
        section.style.display = "none";
        resolve();
        return;
      }

      document.getElementById("laTitle").textContent = la.title || "Untitled";
      document.getElementById("laText").textContent =
        la.text.length > 120 ? la.text.slice(0, 120) + "..." : la.text;

      if (la.timestamp) {
        const ago = formatTimeAgo(la.timestamp);
        document.getElementById("laTime").textContent = ago;
      }

      section.style.display = "block";
      resolve();
    });
  });
}

function formatTimeAgo(ts) {
  const diff = Date.now() - ts;
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

(async function init() {
  const portInput = document.getElementById("portInput");
  const savePort = document.getElementById("savePort");
  const flushBtn = document.getElementById("flushBtn");
  const currentPort = await getStoredPort();
  portInput.value = String(currentPort);

  savePort.addEventListener("click", async () => {
    const value = Number(portInput.value);
    const port = Number.isFinite(value) ? value : DEFAULT_PORT;
    await setStoredPort(port);
    checkHealth();
  });

  if (flushBtn) {
    flushBtn.addEventListener("click", async () => {
      flushBtn.disabled = true;
      flushBtn.textContent = "Flushing...";
      try {
        if (chrome?.runtime?.sendMessage) {
          await chrome.runtime.sendMessage({ action: "flushQueue" });
        }
      } catch {
        // Background may not respond
      }
      flushBtn.textContent = "Flush Now";
      await updateQueueDisplay();
    });
  }

  checkHealth();
  updateQueueDisplay();
  showLastAnnotation();
})();
