/**
 * LaunchCheck audit engine.
 * Parses HTML with DOMParser and returns a structured launch-readiness report.
 */

export const CATEGORIES = [
  { id: "seo", label: "SEO & Meta", weight: 30 },
  { id: "social", label: "Open Graph & Social Preview", weight: 20 },
  { id: "content", label: "Content & Accessibility", weight: 25 },
  { id: "technical", label: "Technical & Launch Readiness", weight: 25 },
];

const CHECK_WEIGHTS = {
  title: 8,
  description: 7,
  canonical: 5,
  robots: 6,
  lang: 4,
  ogTitle: 5,
  ogDescription: 5,
  ogImage: 6,
  twitterCard: 4,
  h1: 7,
  headingHierarchy: 5,
  wordCount: 6,
  imageAlt: 7,
  https: 6,
  viewport: 5,
  favicon: 3,
  noopener: 4,
  emptyLinks: 4,
  renderBlocking: 3,
};

export function normalizeUrl(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";
  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    return new URL(withProtocol).href;
  } catch {
    return "";
  }
}

export function gradeForScore(score) {
  if (score >= 85) return { id: "ready", label: "Launch Ready" };
  if (score >= 70) return { id: "polish", label: "Needs Polish" };
  return { id: "action", label: "Action Required" };
}

export function runAudit(html, options = {}, DOMParserImpl = globalThis.DOMParser) {
  if (typeof DOMParserImpl !== "function") {
    throw new Error("DOMParser is required to run an audit.");
  }

  const source = String(html || "");
  const parser = new DOMParserImpl();
  const doc = parser.parseFromString(source, "text/html");
  const auditedUrl = normalizeUrl(options.url || "");
  const baseUrl = resolveBaseUrl(doc, auditedUrl);

  const checks = [
    checkTitle(doc),
    checkDescription(doc),
    checkCanonical(doc, baseUrl),
    checkRobots(doc),
    checkLang(doc),
    checkOgTitle(doc),
    checkOgDescription(doc),
    checkOgImage(doc, baseUrl),
    checkTwitterCard(doc),
    checkH1(doc),
    checkHeadingHierarchy(doc),
    checkWordCount(doc),
    checkImageAlt(doc),
    checkHttps(auditedUrl, doc, baseUrl),
    checkViewport(doc),
    checkFavicon(doc),
    checkNoopener(doc, auditedUrl, baseUrl),
    checkEmptyLinks(doc),
    checkRenderBlocking(doc),
  ];

  const counts = { pass: 0, warn: 0, fail: 0 };
  for (const check of checks) counts[check.status] += 1;

  const categories = CATEGORIES.map((category) => {
    const items = checks.filter((check) => check.category === category.id);
    const earned = items.reduce((sum, check) => sum + pointsFor(check), 0);
    const max = items.reduce((sum, check) => sum + CHECK_WEIGHTS[check.id], 0);
    const score = max === 0 ? 0 : Math.round((earned / max) * 100);
    return { ...category, score, checks: items.map((check) => check.id) };
  });

  const earnedTotal = checks.reduce((sum, check) => sum + pointsFor(check), 0);
  const maxTotal = checks.reduce((sum, check) => sum + CHECK_WEIGHTS[check.id], 0);
  const score = maxTotal === 0 ? 0 : Math.round((earnedTotal / maxTotal) * 100);
  const grade = gradeForScore(score);

  return {
    generatedAt: new Date().toISOString(),
    url: auditedUrl,
    score,
    grade,
    counts,
    categories,
    checks,
    social: buildSocialPreview(doc, auditedUrl, baseUrl),
    meta: {
      title: textOf(doc.querySelector("title")),
      description: attr(doc.querySelector('meta[name="description" i]'), "content"),
    },
  };
}

function pointsFor(check) {
  const weight = CHECK_WEIGHTS[check.id] || 0;
  if (check.status === "pass") return weight;
  if (check.status === "warn") return weight * 0.5;
  return 0;
}

function resolveBaseUrl(doc, auditedUrl) {
  if (auditedUrl) return auditedUrl;
  const canonical = attr(doc.querySelector('link[rel="canonical" i]'), "href");
  const normalized = normalizeUrl(canonical);
  if (normalized) return normalized;
  const ogUrl = metaProperty(doc, "og:url");
  return normalizeUrl(ogUrl);
}

function checkTitle(doc) {
  const title = textOf(doc.querySelector("title"));
  if (!title) {
    return result("title", "seo", "Page title", "fail", "Missing", "Add a unique <title> between 30 and 60 characters that names the page and the brand.");
  }
  const length = title.length;
  if (length < 30 || length > 60) {
    return result(
      "title",
      "seo",
      "Page title",
      "warn",
      `${length} characters · “${clip(title, 80)}”`,
      "Keep the title between 30 and 60 characters so it stays intact in search results."
    );
  }
  return result("title", "seo", "Page title", "pass", `${length} characters · “${clip(title, 80)}”`, "Title length is in the recommended 30–60 character range.");
}

function checkDescription(doc) {
  const description = attr(doc.querySelector('meta[name="description" i]'), "content");
  if (!description) {
    return result(
      "description",
      "seo",
      "Meta description",
      "fail",
      "Missing",
      "Add <meta name=\"description\"> with 120–160 characters that summarize the page offer."
    );
  }
  const length = description.length;
  if (length < 120 || length > 160) {
    return result(
      "description",
      "seo",
      "Meta description",
      "warn",
      `${length} characters · “${clip(description, 110)}”`,
      "Aim for 120–160 characters so search snippets stay complete without truncation."
    );
  }
  return result(
    "description",
    "seo",
    "Meta description",
    "pass",
    `${length} characters · “${clip(description, 110)}”`,
    "Description length is in the recommended 120–160 character range."
  );
}

function checkCanonical(doc, baseUrl) {
  const href = attr(doc.querySelector('link[rel="canonical" i]'), "href");
  if (!href) {
    return result(
      "canonical",
      "seo",
      "Canonical URL",
      "fail",
      "Missing",
      "Add <link rel=\"canonical\" href=\"https://example.com/page\"> so search engines index the preferred URL."
    );
  }
  const resolved = resolveHref(href, baseUrl);
  if (!resolved) {
    return result("canonical", "seo", "Canonical URL", "fail", href, "Use a valid absolute canonical URL, including https:// and the preferred hostname.");
  }
  if (!/^https?:\/\//i.test(href) && !baseUrl) {
    return result(
      "canonical",
      "seo",
      "Canonical URL",
      "warn",
      href,
      "Canonical is relative. Provide the audited URL or use an absolute https:// canonical."
    );
  }
  if (!/^https:\/\//i.test(resolved)) {
    return result("canonical", "seo", "Canonical URL", "warn", resolved, "Prefer an https:// canonical URL for the live launch page.");
  }
  return result("canonical", "seo", "Canonical URL", "pass", resolved, "Canonical URL is present and resolves to a valid address.");
}

function checkRobots(doc) {
  const robots = [
    attr(doc.querySelector('meta[name="robots" i]'), "content"),
    attr(doc.querySelector('meta[name="googlebot" i]'), "content"),
  ]
    .filter(Boolean)
    .join(", ");

  if (!robots) {
    return result("robots", "seo", "Robots directives", "pass", "No robots meta tag (indexable by default)", "Default indexing is appropriate for a public launch page.");
  }

  const tokens = robots.toLowerCase();
  if (/\bnoindex\b/.test(tokens)) {
    return result(
      "robots",
      "seo",
      "Robots directives",
      "fail",
      robots,
      "Remove noindex before launch. A public page with noindex will not appear in search results."
    );
  }
  if (/\bnofollow\b/.test(tokens) || /\bnone\b/.test(tokens)) {
    return result(
      "robots",
      "seo",
      "Robots directives",
      "warn",
      robots,
      "Review restrictive robots directives. Launch pages usually allow indexing and following links."
    );
  }
  return result("robots", "seo", "Robots directives", "pass", robots, "Robots directives allow indexing.");
}

function checkLang(doc) {
  const lang = attr(doc.documentElement, "lang");
  if (!lang) {
    return result("lang", "seo", "HTML language", "fail", "Missing lang attribute", "Set <html lang=\"en\"> (or the correct language code) for accessibility and search.");
  }
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(lang)) {
    return result("lang", "seo", "HTML language", "warn", lang, "Use a valid BCP 47 language tag such as en or en-PH.");
  }
  return result("lang", "seo", "HTML language", "pass", lang, "The document declares a language.");
}

function checkOgTitle(doc) {
  const value = metaProperty(doc, "og:title");
  if (!value) {
    return result("ogTitle", "social", "Open Graph title", "fail", "Missing og:title", "Add <meta property=\"og:title\"> so shared links show a controlled headline.");
  }
  return result("ogTitle", "social", "Open Graph title", "pass", clip(value, 90), "og:title is present for social previews.");
}

function checkOgDescription(doc) {
  const value = metaProperty(doc, "og:description");
  if (!value) {
    return result(
      "ogDescription",
      "social",
      "Open Graph description",
      "fail",
      "Missing og:description",
      "Add <meta property=\"og:description\"> with a short summary for X, LinkedIn, and Slack."
    );
  }
  return result("ogDescription", "social", "Open Graph description", "pass", clip(value, 120), "og:description is present for social previews.");
}

function checkOgImage(doc, baseUrl) {
  const value = metaProperty(doc, "og:image");
  if (!value) {
    return result(
      "ogImage",
      "social",
      "Open Graph image",
      "fail",
      "Missing og:image",
      "Add a 1200×630 <meta property=\"og:image\"> so shared links render a branded card."
    );
  }
  const resolved = resolveHref(value, baseUrl) || value;
  return result("ogImage", "social", "Open Graph image", "pass", resolved, "og:image is present. Confirm the file is publicly reachable and at least 1200×630.");
}

function checkTwitterCard(doc) {
  const value = attr(doc.querySelector('meta[name="twitter:card" i]'), "content") || metaProperty(doc, "twitter:card");
  if (!value) {
    return result(
      "twitterCard",
      "social",
      "Twitter / X card",
      "warn",
      "Missing twitter:card",
      "Add <meta name=\"twitter:card\" content=\"summary_large_image\"> for a large preview on X."
    );
  }
  return result("twitterCard", "social", "Twitter / X card", "pass", value, "twitter:card is present.");
}

function checkH1(doc) {
  const headings = [...doc.querySelectorAll("h1")].map((node) => textOf(node)).filter(Boolean);
  if (headings.length === 0) {
    return result("h1", "content", "Primary heading", "fail", "0 H1 elements", "Add exactly one H1 that states the page topic.");
  }
  if (headings.length > 1) {
    return result(
      "h1",
      "content",
      "Primary heading",
      "warn",
      `${headings.length} H1 elements · ${headings.map((item) => `“${clip(item, 40)}”`).join(", ")}`,
      "Use a single H1. Convert extra H1s to H2s so the page has one clear topic."
    );
  }
  return result("h1", "content", "Primary heading", "pass", `1 H1 · “${clip(headings[0], 80)}”`, "The page has exactly one H1.");
}

function checkHeadingHierarchy(doc) {
  const headings = [...doc.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((node) => ({
    level: Number(node.tagName.slice(1)),
    text: textOf(node),
  }));
  const counts = { h1: 0, h2: 0, h3: 0 };
  for (const heading of headings) {
    if (heading.level === 1) counts.h1 += 1;
    if (heading.level === 2) counts.h2 += 1;
    if (heading.level === 3) counts.h3 += 1;
  }
  const summary = `H1 ${counts.h1} · H2 ${counts.h2} · H3 ${counts.h3}`;

  if (headings.length === 0) {
    return result("headingHierarchy", "content", "Heading hierarchy", "fail", "No headings found", "Add a logical H1–H3 outline so visitors and assistive tech can scan the page.");
  }

  const skips = [];
  let previous = 0;
  for (const heading of headings) {
    if (previous && heading.level > previous + 1) {
      skips.push(`H${previous} → H${heading.level}`);
    }
    previous = heading.level;
  }

  if (skips.length) {
    return result(
      "headingHierarchy",
      "content",
      "Heading hierarchy",
      "warn",
      `${summary} · skipped ${skips.join(", ")}`,
      "Do not skip heading levels. Follow H1 with H2, then H3, so the outline stays sequential."
    );
  }
  return result("headingHierarchy", "content", "Heading hierarchy", "pass", summary, "Heading levels progress without skips.");
}

function checkWordCount(doc) {
  const words = visibleWords(doc);
  if (words < 150) {
    return result(
      "wordCount",
      "content",
      "Visible word count",
      "warn",
      `${words} words`,
      "Thin pages often struggle to rank and convert. Add useful copy until the body has at least 150 visible words."
    );
  }
  return result("wordCount", "content", "Visible word count", "pass", `${words} words`, "The page has enough visible copy for a launch review.");
}

function checkImageAlt(doc) {
  const missing = [...doc.querySelectorAll("img")]
    .filter((img) => !img.hasAttribute("alt"))
    .map((img) => attr(img, "src") || attr(img, "data-src") || "(no src)");

  if (missing.length) {
    return result(
      "imageAlt",
      "content",
      "Image alt text",
      missing.length > 3 ? "fail" : "warn",
      `${missing.length} image${missing.length === 1 ? "" : "s"} missing alt`,
      "Add alt text to every informative image. Use alt=\"\" only for decorative images.",
      missing
    );
  }
  const total = doc.querySelectorAll("img").length;
  return result("imageAlt", "content", "Image alt text", "pass", total ? `${total} image${total === 1 ? "" : "s"} include alt` : "No images found", "Every image includes an alt attribute.");
}

function checkHttps(auditedUrl, doc, baseUrl) {
  const candidate = auditedUrl || baseUrl || normalizeUrl(attr(doc.querySelector('link[rel="canonical" i]'), "href"));
  if (!candidate) {
    return result(
      "https",
      "technical",
      "HTTPS",
      "warn",
      "No URL available",
      "Enter the live URL or a canonical URL so LaunchCheck can confirm the page is served over HTTPS."
    );
  }
  if (candidate.startsWith("https://")) {
    return result("https", "technical", "HTTPS", "pass", candidate, "The audited address uses HTTPS.");
  }
  return result("https", "technical", "HTTPS", "fail", candidate, "Serve the launch URL over HTTPS and redirect HTTP to HTTPS.");
}

function checkViewport(doc) {
  const viewport = attr(doc.querySelector('meta[name="viewport" i]'), "content");
  if (!viewport) {
    return result(
      "viewport",
      "technical",
      "Mobile viewport",
      "fail",
      "Missing",
      "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"> for mobile layout."
    );
  }
  if (!/width\s*=\s*device-width/i.test(viewport)) {
    return result("viewport", "technical", "Mobile viewport", "warn", viewport, "Include width=device-width so phones render the layout at the correct scale.");
  }
  return result("viewport", "technical", "Mobile viewport", "pass", viewport, "A mobile viewport tag is present.");
}

function checkFavicon(doc) {
  const icon = [...doc.querySelectorAll("link[rel]")].find((link) => {
    const rel = attr(link, "rel").toLowerCase();
    return rel.split(/\s+/).includes("icon") || rel.includes("shortcut icon") || rel.includes("apple-touch-icon");
  });
  if (!icon) {
    return result(
      "favicon",
      "technical",
      "Favicon",
      "warn",
      "No icon link found",
      "Add <link rel=\"icon\" href=\"/favicon.ico\"> and an apple-touch-icon for home-screen bookmarks."
    );
  }
  return result("favicon", "technical", "Favicon", "pass", attr(icon, "href") || attr(icon, "rel"), "A favicon or touch icon is declared.");
}

function checkNoopener(doc, auditedUrl, baseUrl) {
  const host = hostnameOf(auditedUrl || baseUrl);
  const offenders = [];

  for (const link of doc.querySelectorAll('a[target="_blank" i]')) {
    const href = attr(link, "href");
    if (!isExternalHref(href, host, baseUrl)) continue;
    const rel = attr(link, "rel").toLowerCase().split(/\s+/);
    if (!rel.includes("noopener") && !rel.includes("noreferrer")) {
      offenders.push(href || "(empty href)");
    }
  }

  if (offenders.length) {
    return result(
      "noopener",
      "technical",
      "External links with target=_blank",
      "fail",
      `${offenders.length} link${offenders.length === 1 ? "" : "s"} missing rel="noopener"`,
      "Add rel=\"noopener noreferrer\" to every external link that opens in a new tab.",
      offenders
    );
  }
  return result("noopener", "technical", "External links with target=_blank", "pass", "No unsafe new-tab links found", "External new-tab links include noopener or noreferrer.");
}

function checkEmptyLinks(doc) {
  const offenders = [];
  for (const link of doc.querySelectorAll("a")) {
    const href = attr(link, "href").trim();
    const normalized = href.replace(/\s+/g, "").toLowerCase();
    if (
      href === "" ||
      href === "#" ||
      normalized === "javascript:void(0)" ||
      normalized === "javascript:void(0);" ||
      normalized === "javascript:;"
    ) {
      const label = textOf(link) || href || "(empty link)";
      offenders.push(`${label} → ${href || "(empty href)"}`);
    }
  }

  if (offenders.length) {
    return result(
      "emptyLinks",
      "technical",
      "Placeholder links",
      "fail",
      `${offenders.length} empty or placeholder link${offenders.length === 1 ? "" : "s"}`,
      "Replace href=\"#\", empty hrefs, and javascript:void(0) with real destinations before launch.",
      offenders
    );
  }
  return result("emptyLinks", "technical", "Placeholder links", "pass", "No placeholder links found", "Links point to real destinations.");
}

function checkRenderBlocking(doc) {
  const offenders = [...doc.querySelectorAll("head script")]
    .filter((script) => {
      const type = attr(script, "type").toLowerCase();
      if (type === "module") return false;
      if (script.hasAttribute("defer") || script.hasAttribute("async")) return false;
      if (type && type !== "text/javascript" && type !== "application/javascript") return false;
      return true;
    })
    .map((script) => attr(script, "src") || "(inline script)");

  if (offenders.length) {
    return result(
      "renderBlocking",
      "technical",
      "Render-blocking scripts",
      "warn",
      `${offenders.length} blocking script${offenders.length === 1 ? "" : "s"} in <head>`,
      "Move non-critical scripts out of <head>, or add defer, async, or type=\"module\".",
      offenders
    );
  }
  return result("renderBlocking", "technical", "Render-blocking scripts", "pass", "No blocking head scripts", "Head scripts are deferred, async, modules, or absent.");
}

function buildSocialPreview(doc, auditedUrl, baseUrl) {
  const title = metaProperty(doc, "og:title") || textOf(doc.querySelector("title")) || "Untitled page";
  const description =
    metaProperty(doc, "og:description") ||
    attr(doc.querySelector('meta[name="description" i]'), "content") ||
    "No description available for this URL.";
  const rawImage = metaProperty(doc, "og:image");
  const image = rawImage ? resolveHref(rawImage, baseUrl) || rawImage : "";
  const host = hostnameOf(auditedUrl || baseUrl) || "example.com";
  return { title, description, image, host };
}

function visibleWords(doc) {
  const body = doc.body;
  if (!body) return 0;
  const clone = body.cloneNode(true);
  for (const node of clone.querySelectorAll("script, style, noscript, template, svg")) {
    node.remove();
  }
  const text = (clone.textContent || "").replace(/\s+/g, " ").trim();
  if (!text) return 0;
  return text.split(" ").filter(Boolean).length;
}

function isExternalHref(href, host, baseUrl) {
  if (!href) return false;
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("mailto:") || trimmed.startsWith("tel:")) return false;
  try {
    const resolved = new URL(trimmed, baseUrl || "https://launchcheck.local/");
    if (!/^https?:$/i.test(resolved.protocol)) return false;
    if (!host) return true;
    return resolved.hostname !== host;
  } catch {
    return /^https?:\/\//i.test(trimmed);
  }
}

function resolveHref(href, baseUrl) {
  if (!href) return "";
  try {
    return new URL(href, baseUrl || undefined).href;
  } catch {
    try {
      return new URL(href).href;
    } catch {
      return "";
    }
  }
}

function hostnameOf(url) {
  try {
    return url ? new URL(url).hostname : "";
  } catch {
    return "";
  }
}

function metaProperty(doc, property) {
  const node =
    doc.querySelector(`meta[property="${property}" i]`) ||
    doc.querySelector(`meta[name="${property}" i]`);
  return attr(node, "content");
}

function attr(node, name) {
  if (!node || typeof node.getAttribute !== "function") return "";
  return String(node.getAttribute(name) || "").trim();
}

function textOf(node) {
  return node ? String(node.textContent || "").replace(/\s+/g, " ").trim() : "";
}

function clip(value, max) {
  const text = String(value || "");
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function result(id, category, label, status, value, tip, details = []) {
  return { id, category, label, status, value, tip, details };
}
