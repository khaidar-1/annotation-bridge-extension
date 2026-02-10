/**
 * Factory for a mock chrome.* object.
 * Backed by a plain JS object; callbacks are invoked synchronously.
 */
export function createChromeMock() {
  let store = {};
  const alarmListeners = [];
  const installedListeners = [];
  const startupListeners = [];
  const messageListeners = [];
  const createdAlarms = [];
  const createdMenus = [];
  const menuClickListeners = [];
  let badgeText = "";
  let badgeColor = "";

  const mock = {
    storage: {
      local: {
        get(keys, callback) {
          const result = {};
          const keyList = Array.isArray(keys) ? keys : [keys];
          for (const k of keyList) {
            if (k in store) result[k] = store[k];
          }
          callback(result);
        },
        set(items, callback) {
          Object.assign(store, items);
          if (callback) callback();
        },
      },
    },
    alarms: {
      create(name, info) {
        createdAlarms.push({ name, info });
      },
      onAlarm: {
        addListener(fn) {
          alarmListeners.push(fn);
        },
      },
      _fire(name) {
        alarmListeners.forEach((fn) => fn({ name }));
      },
      _created() {
        return createdAlarms;
      },
    },
    runtime: {
      onInstalled: {
        addListener(fn) {
          installedListeners.push(fn);
        },
      },
      onStartup: {
        addListener(fn) {
          startupListeners.push(fn);
        },
      },
      onMessage: {
        addListener(fn) {
          messageListeners.push(fn);
        },
      },
      sendMessage(msg, callback) {
        // Deliver to registered listeners
        for (const fn of messageListeners) {
          const result = fn(msg, {}, callback || (() => {}));
          // If listener returns true, it will respond asynchronously
          if (result === true && callback) return;
        }
        if (callback) callback();
      },
      _fireInstalled() {
        installedListeners.forEach((fn) => fn());
      },
      _fireStartup() {
        startupListeners.forEach((fn) => fn());
      },
    },
    action: {
      setBadgeText({ text }) {
        badgeText = text;
      },
      setBadgeBackgroundColor({ color }) {
        badgeColor = color;
      },
      _getBadgeText() {
        return badgeText;
      },
      _getBadgeColor() {
        return badgeColor;
      },
    },
    contextMenus: {
      create(opts) {
        createdMenus.push(opts);
      },
      onClicked: {
        addListener(fn) {
          menuClickListeners.push(fn);
        },
      },
      _created() {
        return createdMenus;
      },
      _click(menuItemId, tab) {
        menuClickListeners.forEach((fn) =>
          fn({ menuItemId }, tab)
        );
      },
    },
    tabs: {
      sendMessage(tabId, msg) {
        // In tests, this simulates sending to content script
        // We can capture these calls for assertions
        mock.tabs._sentMessages.push({ tabId, msg });
      },
      _sentMessages: [],
    },
    /** Reset the backing store between tests */
    _reset(options = {}) {
      store = {};
      badgeText = "";
      badgeColor = "";
      mock.tabs._sentMessages = [];
      if (!options.keepListeners) {
        alarmListeners.length = 0;
        installedListeners.length = 0;
        startupListeners.length = 0;
        messageListeners.length = 0;
        menuClickListeners.length = 0;
      }
      if (!options.keepAlarms) {
        createdAlarms.length = 0;
      }
      if (!options.keepMenus) {
        createdMenus.length = 0;
      }
    },
    /** Inspect the raw store (for assertions) */
    _store() {
      return store;
    },
  };

  return mock;
}
