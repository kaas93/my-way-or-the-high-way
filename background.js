const RULES_KEY = "mw_rules";

// Open editor page via message from popup
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "openEditor") {
    const url = chrome.runtime.getURL("editor.html") + (msg.ruleId ? `?rule=${msg.ruleId}` : "");
    chrome.tabs.create({ url });
  }
});

// --- Injection timing ---

// On startup and whenever rules change, sync registered content scripts for "start" rules
chrome.runtime.onStartup?.addListener(syncRegisteredScripts);
chrome.runtime.onInstalled?.addListener(syncRegisteredScripts);

// Listen for storage changes to re-sync registrations
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[RULES_KEY]) {
    syncRegisteredScripts();
  }
});

async function syncRegisteredScripts() {
  // Unregister all existing dynamic scripts managed by us
  try {
    const existing = await chrome.scripting.getRegisteredContentScripts();
    const ours = existing.filter(s => s.id.startsWith("mw_"));
    if (ours.length) {
      await chrome.scripting.unregisterContentScripts({ ids: ours.map(s => s.id) });
    }
  } catch {}

  // Register scripts for "start" timing rules
  const data = await chrome.storage.local.get(RULES_KEY);
  const rules = data[RULES_KEY] || [];
  const startRules = rules.filter(r => r.enabled && r.timing === "start");

  const scripts = [];
  for (const rule of startRules) {
    const matches = patternToMatchPatterns(rule.pattern);
    if (!matches.length) continue;

    if (rule.css && rule.css.trim()) {
      scripts.push({
        id: `mw_css_${rule.id}`,
        matches,
        css: [{ code: rule.css }],
        runAt: "document_start",
      });
    }

    if (rule.js && rule.js.trim()) {
      scripts.push({
        id: `mw_js_${rule.id}`,
        matches,
        js: [{ code: rule.js }],
        runAt: "document_start",
        world: "MAIN",
      });
    }
  }

  if (scripts.length) {
    try {
      await chrome.scripting.registerContentScripts(scripts);
    } catch (e) {
      console.warn("[My Way] Failed to register content scripts:", e);
    }
  }
}

// Convert our pattern format to Chrome match patterns
function patternToMatchPatterns(pattern) {
  if (!pattern) return [];
  pattern = pattern.trim().toLowerCase();

  // Already a URL prefix
  if (pattern.startsWith("http://") || pattern.startsWith("https://")) {
    return [pattern.endsWith("*") ? pattern : pattern + "*"];
  }

  // Wildcard subdomain: *.example.com
  if (pattern.startsWith("*.")) {
    return [`*://${pattern}/*`];
  }

  // Plain hostname
  return [`*://${pattern}/*`, `*://www.${pattern}/*`];
}

// --- Programmatic injection for "idle" and "end" rules ---

// "idle" rules: inject on navigation commit (early, DOM may not be ready)
chrome.webNavigation?.onCommitted?.addListener((details) => {
  if (details.frameId !== 0) return;
  injectForTab(details.tabId, details.url, "idle");
});

// "end" rules: inject when page is fully loaded
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete" || !tab.url) return;
  injectForTab(tabId, tab.url, "end");
});

function injectForTab(tabId, url, timing) {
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
      // "start" rules are handled by registered content scripts
      const ruleTiming = rule.timing || "idle";
      if (ruleTiming === "start") continue;
      if (ruleTiming !== timing) continue;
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
