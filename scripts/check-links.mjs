// Link checker for the packaged site (_site).
// - Internal links, images, scripts and styles must exist: a broken one fails the build.
// - Same-page anchors (#id) must point to an element id: failure.
// - External profile links (YouTube, Telegram, ...) are checked over the network and only
//   reported as warnings, so a slow or blocked site never blocks a deploy.
//
// Usage: node scripts/check-links.mjs <siteDir> [basePath]
//   basePath: URL path the site is served under, e.g. /armat-site (for absolute links)

import fs from 'node:fs';
import path from 'node:path';

const siteDir = path.resolve(process.argv[2] || '_site');
const basePath = (process.argv[3] || '').replace(/\/+$/, '');
const isCI = Boolean(process.env.GITHUB_ACTIONS);

const SKIP_EXTERNAL = [
  /^https:\/\/t\.me\/share\//,
  /^https:\/\/wa\.me\//,
  /^https:\/\/www\.facebook\.com\/sharer\//,
  /^https:\/\/x\.com\/intent\//,
  /^https:\/\/unpkg\.com\//,
  /^https:\/\/schema\.org/,
  /^https:\/\/(www\.)?youtube-nocookie\.com\//,
  /goatcounter\.com|plausible\.io|umami|cloudflareinsights\.com|gc\.zgo\.at/
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

function decodeEntities(s) {
  return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

const errors = [];
const external = new Map(); // url -> first file
const htmlFiles = walk(siteDir).filter((f) => !f.includes(`${path.sep}admin${path.sep}`));

for (const file of htmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  const rel = path.relative(siteDir, file);
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const refs = [...html.matchAll(/\s(?:href|src)="([^"]+)"/g)].map((m) => decodeEntities(m[1]));

  for (const ref of refs) {
    if (/^(mailto:|tel:|data:|javascript:|tg:)/i.test(ref)) continue;
    if (/^https?:\/\//i.test(ref)) {
      if (!SKIP_EXTERNAL.some((re) => re.test(ref)) && !external.has(ref)) external.set(ref, rel);
      continue;
    }
    if (ref.startsWith('#')) {
      const id = ref.slice(1);
      if (id && !ids.has(id)) errors.push(`${rel}: anchor ${ref} has no matching id`);
      continue;
    }
    const clean = ref.split('#')[0].split('?')[0];
    if (!clean) continue;
    let target;
    if (clean.startsWith('/')) {
      if (basePath && !clean.startsWith(`${basePath}/`) && clean !== basePath) {
        errors.push(`${rel}: absolute link ${ref} is outside the site base ${basePath}`);
        continue;
      }
      target = path.join(siteDir, clean.slice(basePath.length));
    } else {
      target = path.resolve(path.dirname(file), clean);
    }
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
    if (!fs.existsSync(target)) errors.push(`${rel}: broken link ${ref}`);
  }
}

const warnings = [];
async function checkExternal(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'user-agent': 'Mozilla/5.0 (link-check)' }
    });
    if (res.status >= 400) return `HTTP ${res.status}`;
    if (/^https:\/\/t\.me\/[A-Za-z0-9_]+\/?$/.test(url)) {
      // Telegram answers 200 for any username; a real channel/user page has a title block
      const body = await res.text();
      if (!body.includes('tgme_page_title')) return 'Telegram username does not exist';
    }
    return null;
  } catch (err) {
    return `unreachable (${err.name === 'AbortError' ? 'timeout' : err.message})`;
  } finally {
    clearTimeout(timer);
  }
}

const results = await Promise.all(
  [...external.entries()].map(async ([url, file]) => {
    const problem = await checkExternal(url);
    if (problem) warnings.push(`${file}: ${url} — ${problem}`);
  })
);
void results;

for (const w of warnings) console.log(isCI ? `::warning title=External link::${w}` : `WARN  ${w}`);
for (const e of errors) console.log(isCI ? `::error title=Broken link::${e}` : `ERROR ${e}`);
console.log(
  `Checked ${htmlFiles.length} pages, ${external.size} external links: ${errors.length} error(s), ${warnings.length} warning(s).`
);
process.exit(errors.length ? 1 : 0);
