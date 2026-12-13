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
        injectJs(tabId, rule);
      }
    }
  });
}

// Run user JS via the userScripts API. Unlike injecting a <script> element,
// this bypasses the page's CSP and Trusted Types (e.g. on YouTube).
function injectJs(tabId, rule) {
  if (!userScriptsAvailable()) {
    console.warn("[My Way] userScripts API unavailable: enable \"Allow User Scripts\" for this extension.");
    return;
  }
  chrome.userScripts.execute({
    target: { tabId },
    js: [{ code: rule.js }],
    world: "MAIN",
    injectImmediately: true,
  }).then((results) => {
    for (const r of results || []) {
      if (r.error) console.error(`[My Way] JS error in rule "${rule.pattern}":`, r.error);
    }
  }).catch((e) => console.error(`[My Way] JS injection failed for rule "${rule.pattern}":`, e));
}

function userScriptsAvailable() {
  try {
    chrome.userScripts.getScripts().catch(() => {});
    return true;
  } catch {
    return false;
  }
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
