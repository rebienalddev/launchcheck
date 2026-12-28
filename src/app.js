import { LAUNCHCHECK_CONFIG } from "./config.js";
import { CATEGORIES, normalizeUrl, runAudit } from "./audit.js";
import { SAMPLE_HTML, SAMPLE_URL } from "./sample.js";

const STORAGE = {
  license: "launchcheck.license",
  branding: "launchcheck.branding",
  history: "launchcheck.history",
  draft: "launchcheck.draft",
};

const DEFAULT_BRANDING = {
  agencyName: "",
  website: "",
  email: "",
  accent: "#0f766e",
  logo: "",
  clientName: "",
  summary: "",
};

const FETCH_TIMEOUT_MS = 28000;

const state = {
  mode: "url",
  loading: false,
  report: null,
  html: "",
  pro: false,
  branding: { ...DEFAULT_BRANDING },
};

const els = {};

document.addEventListener("DOMContentLoaded", init);

function init() {
  cacheElements();
  bindEvents();
  restorePersistedState();
  applyBranding();
  renderLicenseUi();
  renderHistory();
  updateBuyLinks();
}

function cacheElements() {
  const ids = [
    "tab-url",
    "tab-html",
    "panel-url",
    "panel-html",
    "url-input",
    "html-url-input",
    "html-input",
    "scan-btn",
    "sample-btn",
    "analyze-html-btn",
    "status-banner",
    "report",
    "print-btn",
    "upgrade-btn",
    "side-upgrade-btn",
    "pro-open-btn",
    "pro-modal",
    "pro-close-btn",
    "license-input",
    "verify-btn",
    "license-status",
    "buy-link",
    "branding-panel",
    "logo-input",
    "logo-clear-btn",
    "agency-name",
    "agency-website",
    "agency-email",
    "accent-color",
    "client-name",
    "exec-summary",
    "save-audit-btn",
    "export-btn",
    "import-input",
    "history-list",
    "history-empty",
    "price-copy",
    "support-email",
    "year",
  ];
  for (const id of ids) els[id] = document.getElementById(id);
}

function bindEvents() {
  els["tab-url"].addEventListener("click", () => setMode("url"));
  els["tab-html"].addEventListener("click", () => setMode("html"));
  els["scan-btn"].addEventListener("click", scanLiveUrl);
  els["sample-btn"].addEventListener("click", loadSampleAudit);
  els["analyze-html-btn"].addEventListener("click", analyzePastedHtml);
  els["print-btn"].addEventListener("click", () => window.print());
  els["upgrade-btn"].addEventListener("click", openProModal);
  els["side-upgrade-btn"].addEventListener("click", openProModal);
  els["pro-open-btn"].addEventListener("click", openProModal);
  els["pro-close-btn"].addEventListener("click", closeProModal);
  els["pro-modal"].addEventListener("click", (event) => {
    if (event.target === els["pro-modal"]) closeProModal();
  });
  els["verify-btn"].addEventListener("click", verifyLicense);
  els["license-input"].addEventListener("keydown", (event) => {
    if (event.key === "Enter") verifyLicense();
  });
  els["url-input"].addEventListener("keydown", (event) => {
    if (event.key === "Enter") scanLiveUrl();
  });
  els["logo-input"].addEventListener("change", onLogoSelected);
  els["logo-clear-btn"].addEventListener("click", clearLogo);
  for (const id of ["agency-name", "agency-website", "agency-email", "accent-color", "client-name", "exec-summary"]) {
    els[id].addEventListener("input", onBrandingInput);
  }
  els["save-audit-btn"].addEventListener("click", saveCurrentAudit);
  els["export-btn"].addEventListener("click", exportJson);
  els["import-input"].addEventListener("change", importJson);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeProModal();
  });
}

function restorePersistedState() {
  state.pro = Boolean(readJson(STORAGE.license)?.verified);
  state.branding = { ...DEFAULT_BRANDING, ...readJson(STORAGE.branding) };
  fillBrandingFields();
  const draft = readJson(STORAGE.draft);
  if (draft?.url) els["url-input"].value = draft.url;
}

function setMode(mode) {
  state.mode = mode;
  const urlActive = mode === "url";
  els["tab-url"].classList.toggle("is-active", urlActive);
  els["tab-html"].classList.toggle("is-active", !urlActive);
  els["tab-url"].setAttribute("aria-selected", String(urlActive));
  els["tab-html"].setAttribute("aria-selected", String(!urlActive));
  els["panel-url"].hidden = !urlActive;
  els["panel-html"].hidden = urlActive;
}

async function scanLiveUrl() {
  const url = normalizeUrl(els["url-input"].value);
  if (!url) {
    showStatus("Enter a valid website URL, such as https://example.com.", "error");
    return;
  }
  els["url-input"].value = url;
  writeJson(STORAGE.draft, { url });
  setLoading(true, `Scanning ${hostname(url)}…`);
  showStatus(`Fetching ${url} through a CORS proxy. This can take a few seconds.`, "info");

  try {
    const html = await fetchHtml(url);
    runAndRender(html, url);
    showStatus(`Audit complete for ${url}.`, "success");
  } catch (error) {
    showStatus(
      `${error.message}. Switch to Paste HTML and paste the page source if this host blocks public proxies.`,
      "error"
    );
  } finally {
    setLoading(false);
  }
}

function analyzePastedHtml() {
  const html = els["html-input"].value.trim();
  if (!html) {
    showStatus("Paste the full HTML source before running the audit.", "error");
    return;
  }
  const url = normalizeUrl(els["html-url-input"].value);
  runAndRender(html, url);
  showStatus(url ? `Offline audit complete for ${url}.` : "Offline audit complete. Add a target URL to enable HTTPS and canonical checks.", "success");
}

function loadSampleAudit() {
  els["url-input"].value = SAMPLE_URL;
  els["html-url-input"].value = SAMPLE_URL;
  els["html-input"].value = SAMPLE_HTML;
  runAndRender(SAMPLE_HTML, SAMPLE_URL);
  showStatus("Sample audit loaded. Review the mixed pass, warn, and fail findings, then print the report.", "success");
}

function runAndRender(html, url) {
  state.html = html;
  state.report = runAudit(html, { url });
  renderReport(state.report);
  els["print-btn"].disabled = false;
  els["save-audit-btn"].disabled = !state.pro;
  els.report.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function fetchHtml(targetUrl) {
  const errors = [];
  for (const candidate of proxyCandidates(targetUrl)) {
    try {
      const payload = await fetchWithTimeout(candidate.url, FETCH_TIMEOUT_MS);
      const html = candidate.json ? extractAllOriginsHtml(payload) : payload;
      if (!looksLikeHtml(html)) {
        throw new Error("Proxy returned a non-HTML response.");
      }
      return html;
    } catch (error) {
      errors.push(`${candidate.label}: ${readableFetchError(error)}`);
    }
  }
  throw new Error(`Could not fetch the page. ${errors.join(" · ")}`);
}

function proxyCandidates(targetUrl) {
  const encoded = encodeURIComponent(targetUrl);
  const list = [];
  const custom = String(LAUNCHCHECK_CONFIG.PROXY_URL || "").trim();
  if (custom) {
    const url = custom.includes("{url}") ? custom.replaceAll("{url}", encoded) : `${custom}${encoded}`;
    list.push({ label: "custom proxy", url });
  }
  list.push({ label: "allorigins", url: `https://api.allorigins.win/raw?url=${encoded}` });
  list.push({ label: "allorigins-json", url: `https://api.allorigins.win/get?url=${encoded}`, json: true });
  list.push({ label: "codetabs", url: `https://api.codetabs.com/v1/proxy?quest=${encoded}` });
  return list;
}

function extractAllOriginsHtml(payload) {
  try {
    const parsed = JSON.parse(payload);
    return String(parsed.contents || "");
  } catch {
    return "";
  }
}

async function fetchWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: "follow" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

function looksLikeHtml(text) {
  const sample = String(text || "").slice(0, 400).toLowerCase();
  return sample.includes("<html") || sample.includes("<!doctype") || sample.includes("<head") || sample.includes("<body") || sample.includes("<title");
}

function readableFetchError(error) {
  if (error?.name === "AbortError") return "timed out";
  return error?.message || "request failed";
}

function renderReport(report) {
  const branding = state.pro ? state.branding : DEFAULT_BRANDING;
  const agencyName = branding.agencyName || "LaunchCheck";
  const generated = new Date(report.generatedAt);
  const dateLabel = generated.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

  els.report.hidden = false;
  els.report.innerHTML = `
    <header class="report-hero">
      <div class="report-brand">
        ${branding.logo ? `<img class="report-logo" src="${escapeAttr(branding.logo)}" alt="${escapeAttr(agencyName)} logo">` : `<div class="mark" aria-hidden="true">LC</div>`}
        <div>
          <p class="eyebrow">Website launch audit</p>
          <h2>${escapeHtml(agencyName)}</h2>
          <p class="muted">${escapeHtml([branding.website, branding.email].filter(Boolean).join(" · ") || "Independent launch review")}</p>
        </div>
      </div>
      <div class="score-block">
        ${scoreRing(report.score)}
        <div>
          <p class="grade grade-${report.grade.id}">${escapeHtml(report.grade.label)}</p>
          <p class="muted">${report.counts.pass} pass · ${report.counts.warn} warn · ${report.counts.fail} fail</p>
        </div>
      </div>
    </header>

    ${
      state.pro && (branding.clientName || branding.summary)
        ? `<section class="exec-card">
            ${branding.clientName ? `<p class="eyebrow">Prepared for</p><h3>${escapeHtml(branding.clientName)}</h3>` : ""}
            ${branding.summary ? `<p>${escapeHtml(branding.summary)}</p>` : ""}
          </section>`
        : ""
    }

    <section class="meta-row">
      <div><span>Audited URL</span><strong>${escapeHtml(report.url || "Not provided")}</strong></div>
      <div><span>Generated</span><strong>${escapeHtml(dateLabel)}</strong></div>
      <div><span>Page title</span><strong>${escapeHtml(report.meta.title || "Missing")}</strong></div>
    </section>

    <section class="category-grid">
      ${report.categories
        .map(
          (category) => `
        <article class="category-card">
          <div class="category-top">
            <h3>${escapeHtml(category.label)}</h3>
            <strong>${category.score}</strong>
          </div>
          <div class="meter"><span style="width:${category.score}%"></span></div>
        </article>`
        )
        .join("")}
    </section>

    <section class="social-card-wrap">
      <div class="section-heading">
        <h3>Social share preview</h3>
        <p>How this URL is likely to appear on X, LinkedIn, and Slack.</p>
      </div>
      <article class="social-card">
        <div class="social-image" id="social-image-slot">
          ${
            report.social.image
              ? `<img src="${escapeAttr(report.social.image)}" alt="Open Graph preview image">`
              : `<div class="social-placeholder">No og:image found</div>`
          }
        </div>
        <div class="social-copy">
          <p class="social-host">${escapeHtml(report.social.host)}</p>
          <h4>${escapeHtml(report.social.title)}</h4>
          <p>${escapeHtml(report.social.description)}</p>
        </div>
      </article>
    </section>

    ${CATEGORIES.map((category) => renderCategoryChecks(category, report)).join("")}

    <footer class="report-footer">
      ${
        state.pro
          ? `<p>${escapeHtml(agencyName)} · ${escapeHtml(branding.email || LAUNCHCHECK_CONFIG.SUPPORT_EMAIL)}</p>`
          : `<p>Generated by LaunchCheck</p>`
      }
    </footer>
  `;

  const previewImg = els.report.querySelector(".social-image img");
  if (previewImg) {
    previewImg.addEventListener("error", () => {
      previewImg.replaceWith(placeholderNode("Open Graph image could not be loaded"));
    });
  }

  for (const button of els.report.querySelectorAll("[data-toggle-details]")) {
    button.addEventListener("click", () => {
      const list = button.parentElement.querySelector(".detail-list");
      const open = list.hasAttribute("hidden");
      list.toggleAttribute("hidden", !open);
      button.textContent = open ? "Hide details" : "Show details";
    });
  }
}

function renderCategoryChecks(category, report) {
  const checks = report.checks.filter((check) => check.category === category.id);
  return `
    <section class="check-group">
      <div class="section-heading">
        <h3>${escapeHtml(category.label)}</h3>
      </div>
      <div class="check-list">
        ${checks.map(renderCheck).join("")}
      </div>
    </section>
  `;
}

function renderCheck(check) {
  const details = check.details?.length
    ? `<button type="button" class="text-btn no-print" data-toggle-details>Show details</button>
       <ul class="detail-list" hidden>${check.details.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
    : "";
  return `
    <article class="check-item status-${check.status}">
      <div class="check-top">
        <h4>${escapeHtml(check.label)}</h4>
        <span class="badge badge-${check.status}">${check.status}</span>
      </div>
      <p class="check-value">${escapeHtml(check.value)}</p>
      <p class="check-tip">${escapeHtml(check.tip)}</p>
      ${details}
    </article>
  `;
}

function scoreRing(score) {
  const radius = 34;
  const circ = 2 * Math.PI * radius;
  const offset = circ - (Math.max(0, Math.min(100, score)) / 100) * circ;
  return `
    <svg class="score-ring" viewBox="0 0 84 84" role="img" aria-label="Launch readiness score ${score} out of 100">
      <circle cx="42" cy="42" r="${radius}" class="ring-track"></circle>
      <circle cx="42" cy="42" r="${radius}" class="ring-value" stroke-dasharray="${circ}" stroke-dashoffset="${offset}"></circle>
      <text x="42" y="47" text-anchor="middle">${score}</text>
    </svg>
  `;
}

function placeholderNode(label) {
  const node = document.createElement("div");
  node.className = "social-placeholder";
  node.textContent = label;
  return node;
}

function setLoading(isLoading, label) {
  state.loading = isLoading;
  els["scan-btn"].disabled = isLoading;
  els["sample-btn"].disabled = isLoading;
  els["scan-btn"].textContent = isLoading ? label || "Scanning…" : "Scan URL";
}

function showStatus(message, tone) {
  els["status-banner"].hidden = false;
  els["status-banner"].className = `status-banner tone-${tone}`;
  els["status-banner"].textContent = message;
}

function openProModal() {
  els["pro-modal"].hidden = false;
  document.body.classList.add("modal-open");
  els["license-input"].focus();
}

function closeProModal() {
  els["pro-modal"].hidden = true;
  document.body.classList.remove("modal-open");
}

async function verifyLicense() {
  const productId = String(LAUNCHCHECK_CONFIG.GUMROAD_PRODUCT_ID || "").trim();
  const licenseKey = els["license-input"].value.trim();
  if (!productId) {
    setLicenseStatus(
      `Pro licensing is not configured yet. Add GUMROAD_PRODUCT_ID in src/config.js after the Gumroad listing is live. Questions: ${LAUNCHCHECK_CONFIG.SUPPORT_EMAIL}`,
      "warn"
    );
    return;
  }
  if (!licenseKey) {
    setLicenseStatus("Enter the license key from your Gumroad receipt.", "error");
    return;
  }

  setLicenseStatus("Verifying license…", "info");
  els["verify-btn"].disabled = true;
  try {
    const body = new URLSearchParams({
      product_id: productId,
      license_key: licenseKey,
      increment_uses_count: "false",
    });
    const response = await fetch("https://api.gumroad.com/v2/licenses/verify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.success) {
      throw new Error(payload.message || "License key could not be verified.");
    }
    writeJson(STORAGE.license, {
      verified: true,
      key: licenseKey,
      verifiedAt: new Date().toISOString(),
      email: payload.purchase?.email || "",
    });
    state.pro = true;
    renderLicenseUi();
    applyBranding();
    if (state.report) renderReport(state.report);
    setLicenseStatus("Pro unlocked. Branding, history, and white-label export are now available.", "success");
  } catch (error) {
    setLicenseStatus(error.message || "License verification failed. Check the key and try again.", "error");
  } finally {
    els["verify-btn"].disabled = false;
  }
}

function renderLicenseUi() {
  document.body.classList.toggle("is-pro", state.pro);
  els["upgrade-btn"].hidden = state.pro;
  els["side-upgrade-btn"].hidden = state.pro;
  els["pro-open-btn"].textContent = state.pro ? "Pro settings" : "Unlock Pro";
  els["branding-panel"].hidden = !state.pro;
  els["save-audit-btn"].disabled = !state.pro || !state.report;
  els["export-btn"].disabled = !state.pro;
  els["price-copy"].textContent = `${LAUNCHCHECK_CONFIG.PRICE_USD} / ${LAUNCHCHECK_CONFIG.PRICE_PHP} one-time`;
  els["support-email"].textContent = LAUNCHCHECK_CONFIG.SUPPORT_EMAIL;
  els["support-email"].href = `mailto:${LAUNCHCHECK_CONFIG.SUPPORT_EMAIL}`;
  els.year.textContent = String(new Date().getFullYear());
}

function updateBuyLinks() {
  const url = String(LAUNCHCHECK_CONFIG.GUMROAD_PRODUCT_URL || "").trim();
  if (url) {
    els["buy-link"].href = url;
    els["buy-link"].hidden = false;
  } else {
    els["buy-link"].hidden = true;
  }
}

function setLicenseStatus(message, tone) {
  els["license-status"].hidden = false;
  els["license-status"].className = `status-banner tone-${tone}`;
  els["license-status"].textContent = message;
}

function fillBrandingFields() {
  els["agency-name"].value = state.branding.agencyName;
  els["agency-website"].value = state.branding.website;
  els["agency-email"].value = state.branding.email;
  els["accent-color"].value = state.branding.accent || DEFAULT_BRANDING.accent;
  els["client-name"].value = state.branding.clientName;
  els["exec-summary"].value = state.branding.summary;
}

function onBrandingInput() {
  if (!state.pro) return;
  state.branding = {
    ...state.branding,
    agencyName: els["agency-name"].value.trim(),
    website: els["agency-website"].value.trim(),
    email: els["agency-email"].value.trim(),
    accent: els["accent-color"].value,
    clientName: els["client-name"].value.trim(),
    summary: els["exec-summary"].value.trim(),
  };
  writeJson(STORAGE.branding, state.branding);
  applyBranding();
  if (state.report) renderReport(state.report);
}

function onLogoSelected(event) {
  if (!state.pro) return;
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > 600_000) {
    showStatus("Choose a logo smaller than 600 KB so it can be stored in this browser.", "error");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    state.branding.logo = String(reader.result || "");
    writeJson(STORAGE.branding, state.branding);
    if (state.report) renderReport(state.report);
  };
  reader.readAsDataURL(file);
}

function clearLogo() {
  state.branding.logo = "";
  els["logo-input"].value = "";
  writeJson(STORAGE.branding, state.branding);
  if (state.report) renderReport(state.report);
}

function applyBranding() {
  const accent = state.pro ? state.branding.accent || DEFAULT_BRANDING.accent : DEFAULT_BRANDING.accent;
  document.documentElement.style.setProperty("--brand", accent);
}

function saveCurrentAudit() {
  if (!state.pro || !state.report) return;
  const history = readJson(STORAGE.history) || [];
  history.unshift({
    id: crypto.randomUUID(),
    savedAt: new Date().toISOString(),
    url: state.report.url,
    score: state.report.score,
    grade: state.report.grade.label,
    clientName: state.branding.clientName,
    report: state.report,
  });
  writeJson(STORAGE.history, history.slice(0, 25));
  renderHistory();
  showStatus("Audit saved to this browser.", "success");
}

function renderHistory() {
  const history = readJson(STORAGE.history) || [];
  els["history-empty"].hidden = history.length > 0;
  els["history-list"].innerHTML = history
    .map(
      (item) => `
      <li>
        <div>
          <strong>${escapeHtml(item.clientName || item.url || "Untitled audit")}</strong>
          <span>${escapeHtml(item.grade)} · ${item.score} · ${escapeHtml(new Date(item.savedAt).toLocaleString())}</span>
        </div>
        <div class="history-actions">
          <button type="button" class="ghost-btn" data-open="${escapeAttr(item.id)}">Open</button>
          <button type="button" class="ghost-btn" data-delete="${escapeAttr(item.id)}">Delete</button>
        </div>
      </li>`
    )
    .join("");

  for (const button of els["history-list"].querySelectorAll("[data-open]")) {
    button.addEventListener("click", () => openHistoryItem(button.getAttribute("data-open")));
  }
  for (const button of els["history-list"].querySelectorAll("[data-delete]")) {
    button.addEventListener("click", () => deleteHistoryItem(button.getAttribute("data-delete")));
  }
}

function openHistoryItem(id) {
  const item = (readJson(STORAGE.history) || []).find((entry) => entry.id === id);
  if (!item?.report) return;
  state.report = item.report;
  renderReport(state.report);
  els["print-btn"].disabled = false;
  showStatus("Saved audit restored.", "success");
}

function deleteHistoryItem(id) {
  const history = (readJson(STORAGE.history) || []).filter((entry) => entry.id !== id);
  writeJson(STORAGE.history, history);
  renderHistory();
}

function exportJson() {
  if (!state.pro) return;
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    branding: state.branding,
    history: readJson(STORAGE.history) || [],
    current: state.report,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `launchcheck-export-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function importJson(event) {
  if (!state.pro) return;
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const payload = JSON.parse(String(reader.result || "{}"));
      if (payload.branding) {
        state.branding = { ...DEFAULT_BRANDING, ...payload.branding };
        writeJson(STORAGE.branding, state.branding);
        fillBrandingFields();
        applyBranding();
      }
      if (Array.isArray(payload.history)) writeJson(STORAGE.history, payload.history);
      if (payload.current) {
        state.report = payload.current;
        renderReport(state.report);
        els["print-btn"].disabled = false;
      }
      renderHistory();
      showStatus("LaunchCheck data imported.", "success");
    } catch {
      showStatus("That file is not a valid LaunchCheck JSON export.", "error");
    }
  };
  reader.readAsText(file);
  event.target.value = "";
}

function readJson(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function hostname(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttr(value) {
  return escapeHtml(value).replaceAll("'", "&#39;");
}
