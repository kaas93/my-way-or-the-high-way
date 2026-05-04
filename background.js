const RULES_KEY = "mw_rules";

// Open editor page via message from popup
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "openEditor") {
    const url = chrome.runtime.getURL("editor.html") + (msg.ruleId ? `?rule=${msg.ruleId}` : "");
    chrome.tabs.create({ url });
  }
});

// Inject CSS/JS on page load
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete" || !tab.url) return;
  injectForTab(tabId, tab.url);
});

// Also inject on navigation committed (catches faster than onUpdated in some cases)
chrome.webNavigation?.onCommitted?.addListener((details) => {
  if (details.frameId !== 0) return;
  setTimeout(() => injectForTab(details.tabId, details.url), 50);
});

function injectForTab(tabId, url) {
  if (!url || url.startsWith("chrome://") || url.startsWith("chrome-extension://")) return;

  let hostname;
  try {
    hostname = new URL(url).hostname;
  } catch {
    return;
  }

  chrome.storage.local.get(RULES_KEY, (data) => {
    const rules = data[RULES_KEY] || [];

    for (const rule of rules) {
      if (!rule.enabled) continue;
      if (!matchPattern(rule.pattern, url, hostname)) continue;

      if (rule.css && rule.css.trim()) {
        chrome.scripting.insertCSS({
          target: { tabId },
          css: rule.css,
        }).catch(() => {});
      }

      if (rule.js && rule.js.trim()) {
        chrome.scripting.executeScript({
          target: { tabId },
          func: (code) => {
            try {
              const s = document.createElement("script");
              s.textContent = code;
              (document.head || document.documentElement).appendChild(s);
              s.remove();
            } catch (e) {
              console.error("[My Way] JS injection error:", e);
            }
          },
          args: [rule.js],
          world: "MAIN",
        }).catch(() => {});
      }
    }
  });
}

function matchPattern(pattern, url, hostname) {
  if (!pattern) return false;
  pattern = pattern.trim().toLowerCase();
  hostname = hostname.toLowerCase();

  if (hostname === pattern || hostname === `www.${pattern}`) return true;
  if (pattern === `www.${hostname}`) return true;

  if (pattern.startsWith("*.")) {
    const base = pattern.slice(2);
    if (hostname === base || hostname.endsWith(`.${base}`)) return true;
  }

  if (pattern.includes("/")) {
    if (url.toLowerCase().startsWith(pattern)) return true;
  }

  return false;
}
