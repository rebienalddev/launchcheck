import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const FORBIDDEN = [
  ["stu", "dent"].join(""),
  ["uni", "versity"].join(""),
  ["sch", "ool"].join(""),
  ["Cavite", " State"].join(""),
  ["Cv", "SU"].join(""),
  ["under", "grad"].join(""),
];
const SKIP_DIRS = new Set([".git", "node_modules"]);
const TEXT_EXT = new Set([".html", ".css", ".js", ".mjs", ".md", ".json", ".txt", ".svg"]);

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed += 1;
    console.log(`  ok  ${message}`);
  } else {
    failed += 1;
    console.error(`  FAIL  ${message}`);
  }
}

function ensureJsdom() {
  try {
    return require("jsdom");
  } catch {
    console.log("Installing jsdom for DOMParser tests…");
    const result = spawnSync("npm", ["install", "--no-fund", "--no-audit", "jsdom"], {
      cwd: root,
      stdio: "inherit",
    });
    if (result.status !== 0) {
      throw new Error("Unable to install jsdom.");
    }
    return require("jsdom");
  }
}

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    const stats = statSync(full);
    if (stats.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

function checkById(report, id) {
  return report.checks.find((check) => check.id === id);
}

const PERFECT_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Northline Studio Launch Pages for Advisory Firms</title>
  <meta name="description" content="Northline Studio designs conversion-focused marketing sites for independent consultants and boutique advisory firms preparing a public launch.">
  <link rel="canonical" href="https://northline.example/">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="icon" href="/favicon.ico">
  <meta property="og:title" content="Northline Studio Launch Pages for Advisory Firms">
  <meta property="og:description" content="Conversion-focused marketing sites for consultants and boutique advisory firms preparing a public launch.">
  <meta property="og:image" content="https://northline.example/og.jpg">
  <meta name="twitter:card" content="summary_large_image">
  <script type="module" src="/assets/app.js"></script>
</head>
<body>
  <h1>Launch-ready marketing sites</h1>
  <h2>What we rebuild</h2>
  <h3>Offer and proof</h3>
  <p>
    Independent consultants hire Northline when a dated brochure site is costing them qualified inbound leads.
    We rebuild the story, tighten the offer, and ship a fast marketing site with clear calls to action,
    case studies, and a contact path that works on every device. Recent launches include advisory firms,
    architecture practices, and specialist clinics that needed a calmer visual system and copy that sounds
    like the principal. Every engagement includes a launch checklist covering metadata, social cards,
    accessibility, and HTTPS so the public URL is ready for search and referrals on day one.
    The finished site explains the offer in plain language, shows proof from recent work, and
    gives visitors a direct path to book a call. Copy, imagery, and contact details are reviewed
    together so the public page feels complete before ads, directories, or partner links go live.
  </p>
  <img src="/images/hero.jpg" alt="Studio workspace with printed wireframes">
  <a href="https://partner.example/referral" target="_blank" rel="noopener noreferrer">Referral partner</a>
  <a href="/contact">Start a project</a>
</body>
</html>`;

const BROKEN_HTML = `<!DOCTYPE html>
<html>
<head>
  <title>Home</title>
  <meta name="robots" content="noindex, nofollow">
  <meta property="og:title" content="Home">
  <script src="/legacy.js"></script>
</head>
<body>
  <h1>Welcome</h1>
  <h1>Another headline</h1>
  <h3>Skipped level</h3>
  <p>Short copy.</p>
  <img src="/hero.jpg">
  <img src="/team.png">
  <a href="#">Pricing</a>
  <a href="">Empty</a>
  <a href="javascript:void(0)">Book</a>
  <a href="https://partner.example" target="_blank">Partner</a>
</body>
</html>`;

async function main() {
  console.log("LaunchCheck sanity tests\n");

  const { JSDOM } = ensureJsdom();
  const { window } = new JSDOM("");
  globalThis.DOMParser = window.DOMParser;

  const audit = await import(pathToFileURL(join(root, "src/audit.js")).href);
  const sample = await import(pathToFileURL(join(root, "src/sample.js")).href);
  const config = await import(pathToFileURL(join(root, "src/config.js")).href);

  console.log("Config");
  assert(config.LAUNCHCHECK_CONFIG.SUPPORT_EMAIL === "rebienaldev@gmail.com", "support email is configured");
  assert(config.LAUNCHCHECK_CONFIG.PRICE_USD === "$19", "USD price is $19");
  assert(config.LAUNCHCHECK_CONFIG.PRICE_PHP === "₱999", "PHP price is ₱999");
  assert(typeof config.LAUNCHCHECK_CONFIG.GUMROAD_PRODUCT_ID === "string", "Gumroad product id placeholder exists");
  assert(typeof config.LAUNCHCHECK_CONFIG.PROXY_URL === "string", "optional proxy URL placeholder exists");

  console.log("\nURL helpers");
  assert(audit.normalizeUrl("example.com") === "https://example.com/", "missing protocol is prefixed with https://");
  assert(audit.normalizeUrl("https://example.com/path") === "https://example.com/path", "absolute https URLs are preserved");
  assert(audit.gradeForScore(90).label === "Launch Ready", "high scores grade as Launch Ready");
  assert(audit.gradeForScore(74).label === "Needs Polish", "mid scores grade as Needs Polish");
  assert(audit.gradeForScore(40).label === "Action Required", "low scores grade as Action Required");

  console.log("\nPerfect fixture");
  const perfect = audit.runAudit(PERFECT_HTML, { url: "https://northline.example/" });
  assert(perfect.checks.length === 19, "audit returns 19 checks");
  assert(perfect.score >= 85, `perfect fixture scores Launch Ready (${perfect.score})`);
  assert(perfect.grade.label === "Launch Ready", "perfect fixture grade is Launch Ready");
  assert(checkById(perfect, "title").status === "pass", "ideal title passes");
  assert(checkById(perfect, "description").status === "pass", "ideal description passes");
  assert(checkById(perfect, "canonical").status === "pass", "canonical URL passes");
  assert(checkById(perfect, "robots").status === "pass", "absent robots meta passes");
  assert(checkById(perfect, "lang").status === "pass", "html lang passes");
  assert(checkById(perfect, "ogImage").status === "pass", "og:image passes");
  assert(checkById(perfect, "h1").status === "pass", "single H1 passes");
  assert(checkById(perfect, "headingHierarchy").status === "pass", "sequential headings pass");
  assert(checkById(perfect, "wordCount").status === "pass", "sufficient word count passes");
  assert(checkById(perfect, "imageAlt").status === "pass", "images with alt pass");
  assert(checkById(perfect, "https").status === "pass", "HTTPS URL passes");
  assert(checkById(perfect, "viewport").status === "pass", "viewport passes");
  assert(checkById(perfect, "favicon").status === "pass", "favicon passes");
  assert(checkById(perfect, "noopener").status === "pass", "noopener links pass");
  assert(checkById(perfect, "emptyLinks").status === "pass", "real links pass");
  assert(checkById(perfect, "renderBlocking").status === "pass", "module scripts are not treated as blocking");
  assert(perfect.social.title.includes("Northline"), "social preview uses og:title");
  assert(perfect.social.image.includes("og.jpg"), "social preview uses og:image");
  assert(perfect.categories.length === 4, "four category scores are returned");

  console.log("\nBroken fixture");
  const broken = audit.runAudit(BROKEN_HTML, { url: "http://northline.example/" });
  assert(broken.score < 70, `broken fixture needs action (${broken.score})`);
  assert(checkById(broken, "title").status === "warn", "short title warns");
  assert(checkById(broken, "description").status === "fail", "missing description fails");
  assert(checkById(broken, "canonical").status === "fail", "missing canonical fails");
  assert(checkById(broken, "robots").status === "fail", "noindex fails on a launch page");
  assert(checkById(broken, "lang").status === "fail", "missing lang fails");
  assert(checkById(broken, "ogDescription").status === "fail", "missing og:description fails");
  assert(checkById(broken, "ogImage").status === "fail", "missing og:image fails");
  assert(checkById(broken, "twitterCard").status === "warn", "missing twitter:card warns");
  assert(checkById(broken, "h1").status === "warn", "multiple H1s warn");
  assert(checkById(broken, "headingHierarchy").status === "warn", "skipped heading levels warn");
  assert(checkById(broken, "wordCount").status === "warn", "thin content warns");
  assert(checkById(broken, "imageAlt").details.length === 2, "missing alt count lists both images");
  assert(checkById(broken, "https").status === "fail", "HTTP URL fails");
  assert(checkById(broken, "viewport").status === "fail", "missing viewport fails");
  assert(checkById(broken, "favicon").status === "warn", "missing favicon warns");
  assert(checkById(broken, "noopener").status === "fail", "target=_blank without noopener fails");
  assert(checkById(broken, "emptyLinks").details.length === 3, "placeholder links are listed");
  assert(checkById(broken, "renderBlocking").status === "warn", "blocking head scripts warn");
  assert(broken.counts.fail > 0 && broken.counts.warn > 0, "broken fixture includes fail and warn counts");

  console.log("\nSample audit");
  const sampleReport = audit.runAudit(sample.SAMPLE_HTML, { url: sample.SAMPLE_URL });
  assert(sampleReport.url === "https://northline.example/", "sample audit keeps the sample URL");
  assert(sampleReport.checks.length === 19, "sample audit runs the full check set");
  assert(sampleReport.social.host === "northline.example", "sample social preview shows the hostname");
  assert(checkById(sampleReport, "title").status === "warn", "sample title is intentionally short");
  assert(checkById(sampleReport, "ogImage").status === "fail", "sample is missing og:image");
  assert(checkById(sampleReport, "imageAlt").details.includes("/images/hero-studio.jpg"), "sample lists the image missing alt");

  console.log("\nRequired files");
  for (const file of ["index.html", "styles.css", "src/config.js", "src/audit.js", "src/app.js", "README.md", "LICENSE"]) {
    assert(statSync(join(root, file)).isFile(), `${file} exists`);
  }
  const css = readFileSync(join(root, "styles.css"), "utf8");
  const app = readFileSync(join(root, "src/app.js"), "utf8");
  assert(css.includes("[hidden]"), "stylesheet honors the hidden attribute");
  assert(css.includes("@media print"), "print stylesheet is present");
  assert(app.includes("https://api.allorigins.win/raw?url="), "live scan uses the allorigins raw proxy");
  assert(app.includes("https://api.codetabs.com/v1/proxy?quest="), "live scan falls back to the codetabs proxy");
  assert(app.includes("https://api.gumroad.com/v2/licenses/verify"), "Pro unlock verifies Gumroad licenses");

  console.log("\nForbidden brand terms");
  const files = walk(root).filter((file) => TEXT_EXT.has(file.slice(file.lastIndexOf("."))));
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const rel = relative(root, file);
    for (const term of FORBIDDEN) {
      const found = text.toLowerCase().includes(term.toLowerCase());
      assert(!found, `${rel} does not contain "${term}"`);
    }
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
