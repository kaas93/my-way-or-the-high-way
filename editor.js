const RULES_KEY = "mw_rules";

const ruleListEl = document.getElementById("ruleList");
const emptyState = document.getElementById("emptyState");
const editorContent = document.getElementById("editorContent");
const patternInput = document.getElementById("rulePattern");
const enabledToggle = document.getElementById("ruleEnabled");
const cssEditor = document.getElementById("cssEditor");
const jsEditor = document.getElementById("jsEditor");
const timingSelect = document.getElementById("ruleTiming");
const addBtn = document.getElementById("addRule");
const deleteBtn = document.getElementById("deleteRule");
const searchInput = document.getElementById("search");
const saveIndicator = document.getElementById("saveIndicator");

let rules = [];
let selectedId = null;
let saveIndicatorTimer;

// --- Storage ---

function loadRules(cb) {
  chrome.storage.local.get(RULES_KEY, (data) => {
    rules = data[RULES_KEY] || [];
    // Migrate: ensure each rule has an id
    let changed = false;
    for (const r of rules) {
      if (!r.id) { r.id = genId(); changed = true; }
    }
    if (changed) saveRules();
    cb();
  });
}

function saveRules(cb) {
  chrome.storage.local.set({ [RULES_KEY]: rules }, () => {
    showSaved();
    if (cb) cb();
  });
}

function showSaving() {
  clearTimeout(saveIndicatorTimer);
  saveIndicator.className = "save-indicator saving";
  saveIndicator.textContent = "Saving...";
}

function showSaved() {
  clearTimeout(saveIndicatorTimer);
  saveIndicator.className = "save-indicator saved";
  saveIndicator.textContent = "Saved";
  saveIndicatorTimer = setTimeout(() => {
    saveIndicator.className = "save-indicator";
    saveIndicator.textContent = "";
  }, 2000);
}

function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// --- Rendering ---

function renderList() {
  const filter = searchInput.value.trim().toLowerCase();
  const filtered = filter
    ? rules.filter(r => r.pattern.toLowerCase().includes(filter))
    : rules;

  if (!filtered.length && !rules.length) {
    ruleListEl.innerHTML = '<li class="list-empty" style="color:#555;cursor:default;justify-content:center;">No rules yet</li>';
  } else if (!filtered.length) {
    ruleListEl.innerHTML = '<li class="list-empty" style="color:#555;cursor:default;justify-content:center;">No matching rules</li>';
  } else {
    ruleListEl.innerHTML = filtered.map(r => {
      const classes = [
        r.id === selectedId ? "active" : "",
        r.enabled ? "enabled" : "",
      ].filter(Boolean).join(" ");
      return `<li class="${classes}" data-id="${r.id}">
        <span class="dot"></span>
        <span class="rule-label">${esc(r.pattern || "untitled")}</span>
      </li>`;
    }).join("");
  }
}

function showEditor(rule) {
  if (!rule) {
    emptyState.style.display = "";
    editorContent.style.display = "none";
    return;
  }
  emptyState.style.display = "none";
  editorContent.style.display = "";
  patternInput.value = rule.pattern;
  enabledToggle.checked = rule.enabled;
  timingSelect.value = rule.timing || "idle";
  cssEditor.value = rule.css || "";
  jsEditor.value = rule.js || "";
}

function selectRule(id) {
  selectedId = id;
  const rule = rules.find(r => r.id === id);
  renderList();
  showEditor(rule || null);
}

function esc(s) {
  return (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// --- Current rule helpers ---

function getSelected() {
  return rules.find(r => r.id === selectedId);
}

function updateSelected(field, value) {
  const rule = getSelected();
  if (!rule) return;
  rule[field] = value;
  saveRules();
  if (field === "pattern" || field === "enabled" || field === "timing") renderList();
}

// --- Events ---

ruleListEl.addEventListener("click", (e) => {
  const li = e.target.closest("li[data-id]");
  if (!li) return;
  selectRule(li.dataset.id);
});

addBtn.addEventListener("click", () => {
  const rule = {
    id: genId(),
    pattern: "",
    css: "",
    js: "",
    enabled: true,
    timing: "idle",
  };
  rules.unshift(rule);
  saveRules();
  selectRule(rule.id);
  patternInput.focus();
});

deleteBtn.addEventListener("click", () => {
  if (!selectedId) return;
  const idx = rules.findIndex(r => r.id === selectedId);
  if (idx === -1) return;
  rules.splice(idx, 1);
  saveRules();
  // Select next or previous
  const next = rules[idx] || rules[idx - 1];
  selectRule(next ? next.id : null);
});

// Debounced save on editor input
let saveTimer;
function debouncedUpdate(field, value) {
  showSaving();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => updateSelected(field, value), 800);
}

patternInput.addEventListener("input", () => debouncedUpdate("pattern", patternInput.value.trim()));
cssEditor.addEventListener("input", () => debouncedUpdate("css", cssEditor.value));
jsEditor.addEventListener("input", () => debouncedUpdate("js", jsEditor.value));
enabledToggle.addEventListener("change", () => updateSelected("enabled", enabledToggle.checked));
timingSelect.addEventListener("change", () => updateSelected("timing", timingSelect.value));

// Save immediately on blur
function flushSave(field, getValue) {
  return () => {
    clearTimeout(saveTimer);
    updateSelected(field, getValue());
  };
}
patternInput.addEventListener("blur", flushSave("pattern", () => patternInput.value.trim()));
cssEditor.addEventListener("blur", flushSave("css", () => cssEditor.value));
jsEditor.addEventListener("blur", flushSave("js", () => jsEditor.value));

// Tab key inserts spaces
for (const el of [cssEditor, jsEditor]) {
  el.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const s = el.selectionStart;
      el.value = el.value.substring(0, s) + "  " + el.value.substring(el.selectionEnd);
      el.selectionStart = el.selectionEnd = s + 2;
      debouncedUpdate(el === cssEditor ? "css" : "js", el.value);
    }
  });
}

// Search/filter
searchInput.addEventListener("input", () => renderList());

// Keyboard shortcuts
document.addEventListener("keydown", (e) => {
  // Ctrl/Cmd+N = new rule
  if ((e.ctrlKey || e.metaKey) && e.key === "n") {
    e.preventDefault();
    addBtn.click();
  }
});

// --- Init ---
loadRules(() => {
  renderList();
  // Deep-link: ?rule=<id> from popup
  const params = new URLSearchParams(window.location.search);
  const targetId = params.get("rule");
  if (targetId && rules.find(r => r.id === targetId)) {
    selectRule(targetId);
  } else if (rules.length) {
    selectRule(rules[0].id);
  }
});
