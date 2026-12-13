const RULES_KEY = "mw_rules";
const contentEl = document.getElementById("content");
const newRuleBtn = document.getElementById("newRule");
const openEditorBtn = document.getElementById("openEditor");

let currentHostname = "";
let currentUrl = "";

// --- Match logic (duplicated from background for popup filtering) ---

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

function esc(s) {
  return (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function describeRule(rule) {
  const parts = [];
  if (rule.css && rule.css.trim()) parts.push("CSS");
  if (rule.js && rule.js.trim()) parts.push("JS");
  return parts.length ? parts.join(" + ") : "empty";
}

function render(rules) {
  const matching = rules.filter(r =>
    matchPattern(r.pattern, currentUrl, currentHostname)
  );

  if (!matching.length) {
    contentEl.innerHTML = `
      <div class="empty">
        No rules for this site.
        <div class="empty-hint">Click <strong>+ New</strong> to create one.</div>
      </div>`;
    return;
  }

  contentEl.innerHTML = matching.map(r => `
    <div class="rule-row" data-id="${r.id}">
      <label class="toggle">
        <input type="checkbox" class="rule-toggle" ${r.enabled ? "checked" : ""}>
        <span class="slider"></span>
      </label>
      <div class="rule-info">
        <div class="rule-pattern">${esc(r.pattern)}</div>
        <div class="rule-meta">${describeRule(r)}</div>
      </div>
      <button class="rule-edit" title="Edit in full editor">&#9998;</button>
    </div>
  `).join("");
}

// --- Events ---

contentEl.addEventListener("change", (e) => {
  if (!e.target.classList.contains("rule-toggle")) return;
  const row = e.target.closest(".rule-row");
  const id = row.dataset.id;
  const enabled = e.target.checked;

  chrome.storage.local.get(RULES_KEY, (data) => {
    const rules = data[RULES_KEY] || [];
    const rule = rules.find(r => r.id === id);
    if (rule) {
      rule.enabled = enabled;
      chrome.storage.local.set({ [RULES_KEY]: rules });
    }
  });
});

contentEl.addEventListener("click", (e) => {
  const editBtn = e.target.closest(".rule-edit");
  if (!editBtn) return;
  const id = editBtn.closest(".rule-row").dataset.id;
  chrome.runtime.sendMessage({ action: "openEditor", ruleId: id });
  window.close();
});

openEditorBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ action: "openEditor" });
  window.close();
});

newRuleBtn.addEventListener("click", () => {
  // Create a new rule pre-filled with current hostname, then open editor
  chrome.storage.local.get(RULES_KEY, (data) => {
    const rules = data[RULES_KEY] || [];
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const host = currentHostname.replace(/^www\./, "") || "example.com";
    rules.unshift({ id, pattern: host, css: "", js: "", enabled: true });
    chrome.storage.local.set({ [RULES_KEY]: rules }, () => {
      chrome.runtime.sendMessage({ action: "openEditor", ruleId: id });
      window.close();
    });
  });
});

// --- Init ---

try {
  chrome.userScripts.getScripts().catch(() => {});
} catch {
  document.getElementById("userScriptsWarning").hidden = false;
}

chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const tab = tabs[0];
  if (tab && tab.url) {
    try {
      const u = new URL(tab.url);
      currentHostname = u.hostname;
      currentUrl = tab.url;
    } catch {}
  }

  chrome.storage.local.get(RULES_KEY, (data) => {
    render(data[RULES_KEY] || []);
  });
});
