import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function readJson(relPath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(rootDir, relPath), 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function loadContentSources() {
  const settings = readJson('data/settings.json', {});
  const translations = {
    ru: readJson('data/pages/ru.json', {}),
    hy: readJson('data/pages/hy.json', {}),
    en: readJson('data/pages/en.json', {})
  };

  const newsDir = path.join(rootDir, 'data', 'news');
  let newsItems = [];
  if (fs.existsSync(newsDir)) {
    const files = fs.readdirSync(newsDir).filter((f) => f.endsWith('.json'));
    newsItems = files
      .map((file) => {
        const item = readJson(path.join('data', 'news', file), null);
        if (!item) return null;
        return {
          id: item.id || file.replace(/\.json$/, ''),
          date: item.date || '',
          tag: item.tag || 'statement',
          pinned: Boolean(item.pinned),
          link: item.link || '',
          cover: String(item.cover || '').replace(/^\/+/, '').replace(/\.\./g, ''),
          translations: item.translations || {}
        };
      })
      .filter(Boolean);
  } else {
    newsItems = readJson('data/news.json', []);
  }

  newsItems.sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return String(b.date || '').localeCompare(String(a.date || ''));
  });

  return { config: settings, translations, news: newsItems };
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---------- Minimal, safe Markdown -> HTML for news bodies (CMS markdown widget) ----------
function safeMdUrl(url) {
  const u = String(url || '').trim();
  if (/^(https?:\/\/|mailto:|#|\/)/i.test(u) || /^[\w./-]+$/.test(u)) return u;
  return '#';
}

function mdInline(text) {
  // input is already HTML-escaped
  return text
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, url) => {
      const href = safeMdUrl(url.replace(/&amp;/g, '&'));
      const ext = /^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a href="${escapeHtml(href)}"${ext}>${label}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/(^|\W)_([^_\n]+)_(?=\W|$)/g, '$1<em>$2</em>');
}

function markdownToHtml(src) {
  const blocks = String(src || '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  const out = [];
  for (const raw of blocks) {
    const block = raw.trim();
    if (!block) continue;
    const lines = block.split('\n');
    const esc = (l) => mdInline(escapeHtml(l));
    let m;
    if ((m = block.match(/^(#{2,4})\s+(.+)$/)) && lines.length === 1) {
      const level = Math.min(4, m[1].length);
      out.push(`<h${level}>${esc(m[2])}</h${level}>`);
    } else if (lines.every((l) => /^\s*[-*+]\s+/.test(l))) {
      out.push('<ul>' + lines.map((l) => `<li>${esc(l.replace(/^\s*[-*+]\s+/, ''))}</li>`).join('') + '</ul>');
    } else if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
      out.push('<ol>' + lines.map((l) => `<li>${esc(l.replace(/^\s*\d+[.)]\s+/, ''))}</li>`).join('') + '</ol>');
    } else if (lines.every((l) => /^>\s?/.test(l))) {
      out.push(`<blockquote><p>${lines.map((l) => esc(l.replace(/^>\s?/, ''))).join('<br />')}</p></blockquote>`);
    } else {
      out.push(`<p>${lines.map(esc).join('<br />')}</p>`);
    }
  }
  return out.join('\n');
}

// ---------- Image optimisation: JPG/PNG -> WebP (max 1920px wide) when cwebp is installed ----------
function imageWidth(file) {
  const buf = fs.readFileSync(file);
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return buf.readUInt32BE(16);
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return buf.readUInt16BE(i + 7);
      i += 2 + len;
    }
  }
  return 0;
}

function optimizeImages() {
  try {
    execFileSync('cwebp', ['-version'], { stdio: 'ignore' });
  } catch (_) {
    console.log('Skipped: WebP conversion (cwebp not installed)');
    return;
  }
  const dirs = ['assets', 'assets/principles', 'assets/uploads'];
  let converted = 0;
  for (const dir of dirs) {
    const abs = path.join(rootDir, dir);
    if (!fs.existsSync(abs)) continue;
    for (const name of fs.readdirSync(abs)) {
      if (!/\.(jpe?g|png)$/i.test(name) || name.startsWith('og-')) continue;
      const src = path.join(abs, name);
      const dst = src.replace(/\.(jpe?g|png)$/i, '.webp');
      if (fs.existsSync(dst) && fs.statSync(dst).mtimeMs >= fs.statSync(src).mtimeMs) continue;
      const args = ['-quiet', '-q', '78', '-m', '6'];
      if (imageWidth(src) > 1920) args.push('-resize', '1920', '0');
      execFileSync('cwebp', [...args, src, '-o', dst]);
      converted++;
    }
  }
  console.log(`Optimized: ${converted} image(s) to WebP`);
}

// ---------- Analytics (cookie-free providers), configured in data/settings.json -> analytics ----------
function analyticsSetup(cfg) {
  const a = cfg.analytics || {};
  const id = String(a.siteId || '').trim();
  const provider = String(a.provider || 'none');
  if (provider === 'none' || !id) return null;
  const custom = /^https:\/\/[^\s"']+$/.test(String(a.scriptUrl || '')) ? String(a.scriptUrl) : '';
  const attr = (v) => escapeHtml(v);
  switch (provider) {
    case 'goatcounter': {
      if (!/^[a-z0-9-]+$/i.test(id)) return null;
      const endpoint = `https://${id}.goatcounter.com`;
      return {
        name: 'GoatCounter',
        tag: `<script data-goatcounter="${endpoint}/count" async src="https://gc.zgo.at/count.js"></script>`,
        scriptOrigins: ['https://gc.zgo.at'],
        connectOrigins: [endpoint]
      };
    }
    case 'plausible': {
      const src = custom || 'https://plausible.io/js/script.js';
      const origin = new URL(src).origin;
      return {
        name: 'Plausible',
        tag: `<script defer data-domain="${attr(id)}" src="${attr(src)}"></script>`,
        scriptOrigins: [origin],
        connectOrigins: [origin]
      };
    }
    case 'umami': {
      const src = custom || 'https://cloud.umami.is/script.js';
      const origin = new URL(src).origin;
      const connect = custom ? [origin] : [origin, 'https://api-gateway.umami.dev'];
      return {
        name: 'Umami',
        tag: `<script defer data-website-id="${attr(id)}" src="${attr(src)}"></script>`,
        scriptOrigins: [origin],
        connectOrigins: connect
      };
    }
    case 'cloudflare':
      return {
        name: 'Cloudflare Web Analytics',
        tag: `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon="${attr(JSON.stringify({ token: id }))}"></script>`,
        scriptOrigins: ['https://static.cloudflareinsights.com'],
        connectOrigins: ['https://cloudflareinsights.com']
      };
    default:
      return null;
  }
}

const analyticsNotes = {
  ru: (n) => `Для подсчёта посещений мы используем ${n} — сервис без cookie, который не собирает персональные данные и не отслеживает вас на других сайтах.`,
  hy: (n) => `Այցելությունները հաշվելու համար օգտագործում ենք ${n}՝ առանց cookie-ների ծառայություն, որը չի հավաքում անձնական տվյալներ և չի հետևում ձեզ այլ կայքերում։`,
  en: (n) => `We use ${n}, a cookie-free service, to count visits. It does not collect personal data or track you on other websites.`
};

// Cache-busting: ?v=<content hash> so browsers never mix a new page with an old script
function versioned(relPath) {
  try {
    const hash = crypto.createHash('sha1').update(fs.readFileSync(path.join(rootDir, relPath))).digest('hex').slice(0, 8);
    return `${relPath}?v=${hash}`;
  } catch (_) {
    return relPath;
  }
}

// Serve a compressed .webp sibling when one exists next to a .jpg/.png
function preferWebp(relPath) {
  const clean = String(relPath || '');
  const webp = clean.replace(/\.(jpe?g|png)$/i, '.webp');
  if (webp !== clean && fs.existsSync(path.join(rootDir, webp))) return webp;
  return clean;
}

function safeHref(url, fallback = '#') {
  const trimmed = String(url || '').trim();
  if (trimmed.startsWith('#') || trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return fallback;
}

const brandMarkSvg = `<svg viewBox="0 0 44 44" fill="none">
            <circle cx="22" cy="22" r="16.5" stroke="#D4A359" stroke-opacity="0.38" stroke-width="1.2" stroke-dasharray="2.5 3.5" />
            <path d="M22 10v13" stroke="#E3B35B" stroke-width="2.4" stroke-linecap="round" />
            <path d="M22 23c0 6-5 9.5-10.5 11.5" stroke="#D96B27" stroke-width="2.4" stroke-linecap="round" />
            <path d="M22 23c0 6 5 9.5 10.5 11.5" stroke="#D96B27" stroke-width="2.4" stroke-linecap="round" />
            <path d="M22 23c-1.5 5-3.5 9-3.5 13.5" stroke="#C8553D" stroke-width="2" stroke-linecap="round" />
            <path d="M22 23c1.5 5 3.5 9 3.5 13.5" stroke="#C8553D" stroke-width="2" stroke-linecap="round" />
            <circle cx="22" cy="10.5" r="2.8" fill="#E3B35B" />
          </svg>`;

const principleIcons = [
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18"/><path d="M4 6h16"/><path d="M4.5 6v14"/><path d="M19.5 6v14"/><path d="M7 20v-7.5a2 2 0 0 1 4 0V20"/><path d="M13 20v-7.5a2 2 0 0 1 4 0V20"/></svg>`,
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4.5 6.2v5.5c0 4.6 3.1 8.5 7.5 9.8 4.4-1.3 7.5-5.2 7.5-9.8V6.2L12 3Z"/><path d="m9.2 12.2 2 2 3.8-4"/></svg>`,
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 19.5 7.3v9.4L12 21l-7.5-4.3V7.3L12 3Z"/><path d="M8.8 11.5 12 8.3l3.2 3.2"/><path d="M8.8 15.5 12 12.3l3.2 3.2"/></svg>`,
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.8"/><path d="M12 7.2 13.3 10.7 16.8 12l-3.5 1.3L12 16.8l-1.3-3.5L7.2 12l3.5-1.3L12 7.2Z"/></svg>`
];

const formatIcons = [
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.8"/><path d="M3.2 12h17.6"/><path d="M12 3.2a13.5 13.5 0 0 1 0 17.6"/><path d="M12 3.2a13.5 13.5 0 0 0 0 17.6"/></svg>`,
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h12.5v15H7a2.5 2.5 0 0 0-2.5 2.5v-15Z"/><path d="M19.5 18v3H7a2.5 2.5 0 0 1-2.5-2.5"/><path d="M9 7.5h6.5"/><path d="M9 11h4.5"/></svg>`,
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9.5" y="3.2" width="5" height="10.3" rx="2.5"/><path d="M5.5 11.2a6.5 6.5 0 0 0 13 0"/><path d="M12 17.7v3.3"/><path d="M8.5 21h7"/></svg>`
];

const heroAlts = {
  ru: 'Вид на Ереван и гору Арарат на закате',
  hy: 'Երևանի և Արարատ լեռան տեսարանը մայրամուտին',
  en: 'View of Yerevan and Mount Ararat at dusk'
};

const ogLocales = {
  ru: 'ru_RU',
  hy: 'hy_AM',
  en: 'en_US'
};

const { config, translations, news } = loadContentSources();
optimizeImages();
const analytics = analyticsSetup(config);
if (analytics) {
  for (const [lang, t] of Object.entries(translations)) {
    if (Array.isArray(t?.privacy?.points) && analyticsNotes[lang]) t.privacy.points.push(analyticsNotes[lang](analytics.name));
  }
  console.log(`Analytics: ${analytics.name}`);
}
const analyticsTag = analytics ? `\n  ${analytics.tag}` : '';
const ogDefaultRel = fs.existsSync(path.join(rootDir, 'assets', 'og-default.jpg')) ? 'assets/og-default.jpg' : null;
const effectiveSiteUrl = config.customDomain
  ? `https://${String(config.customDomain).replace(/^https?:\/\//, '').replace(/\/+$/, '')}`
  : config.siteUrl || 'https://messer1337.github.io/armat-site';
const baseSiteUrl = effectiveSiteUrl.replace(/\/+$/, '');
const heroAssetRel = String(config.heroImage || 'assets/yerevan-cascade.jpg').replace(/^\/+/, '').replace(/\.\./g, '');
const safeYoutubeUrl = safeHref(config.youtubeUrl, '#media');
const safeTiktokUrl = safeHref(config.tiktokUrl, '#media');
const safeFacebookUrl = safeHref(config.facebookUrl, '#media');
const safeTelegramUrl = safeHref(config.telegramUrl, '#participate');
const safeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(config.email || '').trim())
  ? String(config.email).trim()
  : 'contact@armat.am';
const publicCsp = [
  "default-src 'self'",
  `script-src 'self'${analytics ? ' ' + analytics.scriptOrigins.join(' ') : ''}`,
  "style-src 'self'",
  "font-src 'self' data:",
  "img-src 'self' data: https:",
  "frame-src https://www.youtube-nocookie.com https://www.youtube.com",
  `connect-src 'self' https://api.web3forms.com https://formspree.io${analytics ? ' ' + analytics.connectOrigins.join(' ') : ''}`,
  "object-src 'none'",
  "base-uri 'self'"
].join('; ');

const pages = [
  { lang: 'ru', outFile: 'index.html', pathSuffix: '/', assetPrefix: '', links: { hy: 'hy/', ru: './', en: 'en/' } },
  { lang: 'hy', outFile: 'hy/index.html', pathSuffix: '/hy/', assetPrefix: '../', links: { hy: './', ru: '../', en: '../en/' } },
  { lang: 'en', outFile: 'en/index.html', pathSuffix: '/en/', assetPrefix: '../', links: { hy: '../hy/', ru: '../', en: './' } }
];

function renderLangSwitcher(page, extraClass = '') {
  const cls = extraClass ? `lang-switcher ${extraClass}` : 'lang-switcher';
  const buttons = [
    { code: 'hy', label: 'ՀԱՅ' },
    { code: 'ru', label: 'РУС' },
    { code: 'en', label: 'ENG' }
  ]
    .map(({ code, label }) => {
      const isCurrent = page.lang === code;
      const activeCls = isCurrent ? ' active' : '';
      const currentAttr = isCurrent ? ' aria-current="page"' : '';
      return `<a class="lang-btn${activeCls}" data-lang="${code}" href="${page.links[code]}"${currentAttr}>${label}</a>`;
    })
    .join('\n          ');
  return `<div class="${cls}" role="group">\n          ${buttons}\n        </div>`;
}

function renderHtml(page) {
  const t = translations[page.lang];
  const p = page.assetPrefix;
  const canonicalUrl = `${baseSiteUrl}${page.pathSuffix}`;
  const ogImageUrl = `${baseSiteUrl}/${ogDefaultRel || heroAssetRel}`;

  const defaultPrincipleImages = [
    'assets/principles/heritage.jpg',
    'assets/principles/sovereignty.jpg',
    'assets/principles/defense.jpg'
  ];

  const principlesHtml = t.principles.items
    .map((item, idx) => {
      const imgPath = String(item.image || defaultPrincipleImages[idx] || defaultPrincipleImages[0])
        .replace(/^\/+/, '')
        .replace(/\.\./g, '');
      return `          <article class="principle-card">
            <div class="principle-media">
              <img src="${p}${escapeHtml(preferWebp(imgPath))}" alt="${escapeHtml(item.title)}" width="1200" height="675" loading="lazy" decoding="async" />
              <div class="principle-badge-overlay">
                <span class="principle-badge-num">${escapeHtml(item.num)}</span>
                <span>${escapeHtml(item.tag)}</span>
              </div>
            </div>
            <div class="principle-body">
              <h3>${escapeHtml(item.title)}</h3>
              <p>${escapeHtml(item.text)}</p>
            </div>
          </article>`;
    })
    .join('\n');

  const formatsHtml = t.media.formats
    .map(
      (item, idx) => `          <div class="format-item">
            <div class="format-icon" aria-hidden="true">
              ${formatIcons[idx] || formatIcons[0]}
            </div>
            <div>
              <h4>${escapeHtml(item.title)}</h4>
              <p>${escapeHtml(item.desc)}</p>
            </div>
          </div>`
    )
    .join('\n');

  const roleCards = Array.isArray(t.participate.roleCards)
    ? t.participate.roleCards
    : (t.participate.roles || []).map((r) => ({ title: r, desc: '', hint: '' }));

  const roleCardsHtml = roleCards
    .map(
      (rc, idx) => `<button type="button" class="role-option-card${idx === 0 ? ' active' : ''}" data-role-idx="${idx}" aria-pressed="${idx === 0 ? 'true' : 'false'}">
                  <span class="role-option-top">
                    <span class="role-option-title">${escapeHtml(rc.title)}</span>
                    <span class="role-option-check" aria-hidden="true">✓</span>
                  </span>
                  <span class="role-option-desc">${escapeHtml(rc.desc || '')}</span>
                </button>`
    )
    .join('\n                ');
  const initialRoleHint = roleCards[0]?.hint || '';

  const visibleNews = news.slice(0, 5);
  const secondaryNewsCols = Math.max(0, visibleNews.length - 1) === 3 ? '3' : '2';
  const arrowRightSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="M13.5 6.5 19 12l-5.5 5.5" /></svg>`;

  const newsCardsHtml = visibleNews
    .map((item, idx) => {
      const loc = item.translations?.[page.lang] || item.translations?.ru || item.translations?.en || {};
      const tagLabel = (t.news?.tags && t.news.tags[item.tag]) || item.tag || '';
      const pinHtml = item.pinned ? `<span class="news-pinned">• ${escapeHtml(t.news.pinnedBadge)}</span>` : '';
      const safeLink =
        item.link && (item.link.startsWith('#') || item.link.startsWith('https://') || item.link.startsWith('http://'))
          ? item.link
          : '';
      const targetAttr = safeLink.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : '';
      const linkHtml = safeLink
        ? `\n            <a class="news-link" href="${escapeHtml(safeLink)}"${targetAttr}><span>${escapeHtml(t.news.readMore)}</span>${arrowRightSvg}</a>`
        : '';

      const dateParts = (() => {
        const d = new Date(`${item.date}T00:00:00`);
        if (Number.isNaN(d.getTime())) return { full: item.date || '', day: '', monthYear: item.date || '' };
        const locale = page.lang === 'hy' ? 'hy-AM' : page.lang === 'en' ? 'en-US' : 'ru-RU';
        return {
          full: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(d),
          day: String(d.getDate()).padStart(2, '0'),
          monthYear: new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric' }).format(d)
        };
      })();

      const metaHtml = `<div class="news-meta">
              <span class="news-tag news-tag--${escapeHtml(item.tag || 'statement')}"><span class="news-tag-dot" aria-hidden="true"></span>${escapeHtml(tagLabel)}</span>
              ${pinHtml}
              <time class="news-date" datetime="${escapeHtml(item.date || '')}">${escapeHtml(dateParts.full)}</time>
            </div>`;

      if (idx === 0) {
        return `          <article class="news-card--featured">
            <div class="news-featured-body">
              ${metaHtml}
              <h3><a class="news-title-link" href="news/${newsSlug(item)}/">${escapeHtml(loc.title || '')}</a></h3>
              <p>${escapeHtml(loc.summary || '')}</p>${linkHtml}
            </div>
            <div class="news-featured-aside">
              <div class="news-featured-date-block">
                <span class="news-featured-day">${escapeHtml(dateParts.day)}</span>
                <span class="news-featured-month">${escapeHtml(dateParts.monthYear)}</span>
              </div>
              <svg class="news-featured-emblem" viewBox="0 0 44 44" fill="none" aria-hidden="true">
                <circle cx="22" cy="22" r="16.5" stroke="#D4A359" stroke-opacity="0.45" stroke-width="1.2" stroke-dasharray="2.5 3.5" />
                <path d="M22 10v13" stroke="#E3B35B" stroke-width="2.4" stroke-linecap="round" />
                <path d="M22 23c0 6-5 9.5-10.5 11.5" stroke="#D96B27" stroke-width="2.4" stroke-linecap="round" />
                <path d="M22 23c0 6 5 9.5 10.5 11.5" stroke="#D96B27" stroke-width="2.4" stroke-linecap="round" />
                <path d="M22 23c-1.5 5-3.5 9-3.5 13.5" stroke="#C8553D" stroke-width="2" stroke-linecap="round" />
                <path d="M22 23c1.5 5 3.5 9 3.5 13.5" stroke="#C8553D" stroke-width="2" stroke-linecap="round" />
                <circle cx="22" cy="10.5" r="2.8" fill="#E3B35B" />
              </svg>
            </div>
          </article>`;
      }

      return `          <article class="news-card">
            ${metaHtml}
            <h3><a class="news-title-link" href="news/${newsSlug(item)}/">${escapeHtml(loc.title || '')}</a></h3>
            <p>${escapeHtml(loc.summary || '')}</p>${linkHtml}
          </article>`;
    })
    .join('\n');

  const schemaJson = JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization',
          '@id': `${baseSiteUrl}/#organization`,
          name: t.brand.name,
          alternateName: ['ARMAT', 'АРМАТ', 'ԱՐՄԱՏ'],
          url: canonicalUrl,
          description: t.meta.description,
          email: config.email || 'contact@armat.am',
          sameAs: [safeYoutubeUrl, safeTiktokUrl, safeFacebookUrl, safeTelegramUrl].filter((u) => u && u.startsWith('https://'))
        },
        {
          '@type': 'WebSite',
          '@id': `${baseSiteUrl}/#website`,
          url: `${baseSiteUrl}/`,
          name: t.meta.title,
          inLanguage: ['hy', 'ru', 'en'],
          publisher: { '@id': `${baseSiteUrl}/#organization` }
        }
      ]
    },
    null,
    2
  ).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="${page.lang}" data-asset-prefix="${p}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${escapeHtml(publicCsp)}" />
  <title>${escapeHtml(t.meta.title)}</title>
  <meta name="description" content="${escapeHtml(t.meta.description)}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="canonical" href="${canonicalUrl}" />
  <link rel="alternate" hreflang="ru" href="${baseSiteUrl}/" />
  <link rel="alternate" hreflang="hy" href="${baseSiteUrl}/hy/" />
  <link rel="alternate" hreflang="en" href="${baseSiteUrl}/en/" />
  <link rel="alternate" hreflang="x-default" href="${baseSiteUrl}/" />

  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${escapeHtml(t.brand.name)}" />
  <meta property="og:locale" content="${ogLocales[page.lang]}" />
  <meta property="og:url" content="${canonicalUrl}" />
  <meta property="og:title" content="${escapeHtml(t.meta.title)}" />
  <meta property="og:description" content="${escapeHtml(t.meta.description)}" />
  <meta property="og:image" content="${ogImageUrl}" />
  <meta property="og:image:width" content="${ogDefaultRel ? 1200 : 1920}" />
  <meta property="og:image:height" content="${ogDefaultRel ? 630 : 1288}" />
  <meta property="og:image:alt" content="${escapeHtml(heroAlts[page.lang])}" />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(t.meta.title)}" />
  <meta name="twitter:description" content="${escapeHtml(t.meta.description)}" />
  <meta name="twitter:image" content="${ogImageUrl}" />

  <link rel="icon" href="${p}favicon.ico" sizes="any" />
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23121726'/%3E%3Cpath d='M32 12v22m0 0c0 8-7 13-14 16m14-16c0 8 7 13 14 16M32 34c-2 6-5 12-5 18m5-18c2 6 5 12 5 18' stroke='%23D96B27' stroke-width='3.5' stroke-linecap='round' fill='none'/%3E%3Ccircle cx='32' cy='12' r='4' fill='%23E3B35B'/%3E%3C/svg%3E" />
  <link rel="apple-touch-icon" sizes="180x180" href="${p}apple-touch-icon.png" />

  <link rel="stylesheet" href="${p}${versioned('assets/fonts.css')}" />
  <link rel="stylesheet" href="${p}${versioned('styles.css')}" />
  <script type="application/ld+json">
${schemaJson}
  </script>${analyticsTag}
</head>
<body>
  <a class="skip-link" href="#main-content" data-i18n="nav.skip">${escapeHtml(t.nav.skip)}</a>

  <header class="site-header" id="site-header">
    <div class="container header-inner">
      <a href="#top" class="brand">
        <span class="brand-mark" aria-hidden="true">
          ${brandMarkSvg}
        </span>
        <span class="brand-text">
          <span class="brand-name" data-i18n="brand.name">${escapeHtml(t.brand.name)}</span>
          <span class="brand-sub" data-i18n="brand.sub">${escapeHtml(t.brand.sub)}</span>
        </span>
      </a>

      <nav class="desktop-nav">
        <a href="#about" data-i18n="nav.about">${escapeHtml(t.nav.about)}</a>
        <a href="#principles" data-i18n="nav.principles">${escapeHtml(t.nav.principles)}</a>
        <a href="#media" data-i18n="nav.media">${escapeHtml(t.nav.media)}</a>
        <a href="#news" data-i18n="nav.news">${escapeHtml(t.nav.news)}</a>
        <a href="#participate" data-i18n="nav.join">${escapeHtml(t.nav.join)}</a>
      </nav>

      <div class="header-actions">
        ${renderLangSwitcher(page)}

        <a href="#participate" class="btn btn-primary btn-sm header-cta">
          <span data-i18n="nav.cta">${escapeHtml(t.nav.cta)}</span>
        </a>

        <button
          type="button"
          class="mobile-menu-toggle"
          id="mobile-menu-toggle"
          aria-expanded="false"
          aria-controls="mobile-drawer"
          aria-label="${escapeHtml(t.nav.menuOpen)}"
        >
          <span></span>
          <span></span>
          <span></span>
        </button>
      </div>
    </div>

    <div class="mobile-drawer" id="mobile-drawer" hidden>
      <div class="container mobile-drawer-inner">
        <nav class="mobile-nav">
          <a href="#about" class="mobile-nav-link" data-i18n="nav.about">${escapeHtml(t.nav.about)}</a>
          <a href="#principles" class="mobile-nav-link" data-i18n="nav.principles">${escapeHtml(t.nav.principles)}</a>
          <a href="#media" class="mobile-nav-link" data-i18n="nav.media">${escapeHtml(t.nav.media)}</a>
          <a href="#news" class="mobile-nav-link" data-i18n="nav.news">${escapeHtml(t.nav.news)}</a>
          <a href="#participate" class="mobile-nav-link" data-i18n="nav.join">${escapeHtml(t.nav.join)}</a>
        </nav>
        <div class="mobile-drawer-footer">
          ${renderLangSwitcher(page, 'lang-switcher--mobile')}
          <a href="#participate" class="btn btn-primary mobile-drawer-cta">
            <span data-i18n="nav.cta">${escapeHtml(t.nav.cta)}</span>
          </a>
        </div>
      </div>
    </div>
  </header>

  <main id="main-content">
    <section class="hero" id="top">
      <div class="hero-media" aria-hidden="true">
        <img
          src="${p}${escapeHtml(preferWebp(heroAssetRel))}"
          width="1920"
          height="1288"
          alt="${escapeHtml(heroAlts[page.lang])}"
          class="hero-bg"
          fetchpriority="high"
        />
        <div class="hero-overlay"></div>
      </div>

      <div class="container hero-content">
        <div class="hero-text">
          <div class="hero-kicker">
            <span class="flag-dots" aria-hidden="true">
              <span class="dot-am"></span>
            </span>
            <span data-i18n="hero.eyebrow">${escapeHtml(t.hero.eyebrow)}</span>
          </div>

          <div class="hero-title-rotator">
            <h1 class="hero-title hero-title-variant is-active" data-i18n="hero.title">${escapeHtml(t.hero.title)}</h1>
${(Array.isArray(t.hero.titleAlts) ? t.hero.titleAlts : [])
  .map((alt, i) => `            <p class="hero-title hero-title-variant" aria-hidden="true" data-i18n="hero.titleAlts.${i}">${escapeHtml(alt)}</p>`)
  .join('\n')}
          </div>

          <p class="hero-subtitle" data-i18n="hero.subtitle">${escapeHtml(t.hero.subtitle)}</p>

          <div class="hero-actions">
            <a href="#participate" class="btn btn-primary btn-lg js-join-trigger">
              <span class="cta-pulse-dot" aria-hidden="true"></span>
              <span data-i18n="hero.primaryCta">${escapeHtml(t.hero.primaryCta)}</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M5 12h14" />
                <path d="M13.5 6.5 19 12l-5.5 5.5" />
              </svg>
            </a>

            <a
              href="${escapeHtml(safeYoutubeUrl)}"
              class="btn btn-outline-light btn-lg js-youtube-link"
              target="_blank"
              rel="noopener noreferrer"
            >
              <svg class="icon-yt" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" />
              </svg>
              <span data-i18n="hero.secondaryCta">${escapeHtml(t.hero.secondaryCta)}</span>
            </a>
          </div>
        </div>

        <div class="hero-pillars">
          <a href="#principles" class="pillar-chip">
            <span class="pillar-index">01</span>
            <span data-i18n="hero.badgeRoots">${escapeHtml(t.hero.badgeRoots)}</span>
          </a>
          <a href="#principles" class="pillar-chip">
            <span class="pillar-index">02</span>
            <span data-i18n="hero.badgeSovereignty">${escapeHtml(t.hero.badgeSovereignty)}</span>
          </a>
          <a href="#principles" class="pillar-chip">
            <span class="pillar-index">03</span>
            <span data-i18n="hero.badgeArmy">${escapeHtml(t.hero.badgeArmy)}</span>
          </a>
        </div>
      </div>
    </section>

    <section class="section section-manifesto" id="about">
      <div class="container manifesto-grid">
        <div class="manifesto-left reveal">
          <span class="section-eyebrow" data-i18n="manifesto.eyebrow">${escapeHtml(t.manifesto.eyebrow)}</span>
          <h2 class="section-title" data-i18n="manifesto.title">${escapeHtml(t.manifesto.title)}</h2>

          <div class="manifesto-quote-card">
            <blockquote data-i18n="manifesto.quote">${escapeHtml(t.manifesto.quote)}</blockquote>
            <cite data-i18n="manifesto.quoteAuthor">${escapeHtml(t.manifesto.quoteAuthor)}</cite>
          </div>
        </div>

        <div class="manifesto-right reveal">
          <p class="manifesto-lead" data-i18n="manifesto.lead">${escapeHtml(t.manifesto.lead)}</p>
          <p class="manifesto-body" data-i18n="manifesto.p1">${escapeHtml(t.manifesto.p1)}</p>
          <p class="manifesto-body" data-i18n="manifesto.p2">${escapeHtml(t.manifesto.p2)}</p>

          <div class="tri-accent-bar" aria-hidden="true">
            <span class="bar-red"></span>
            <span class="bar-blue"></span>
            <span class="bar-apricot"></span>
          </div>
        </div>
      </div>
    </section>

    <section class="section section-principles" id="principles">
      <div class="container">
        <div class="section-header reveal">
          <span class="section-eyebrow" data-i18n="principles.eyebrow">${escapeHtml(t.principles.eyebrow)}</span>
          <h2 class="section-title" data-i18n="principles.title">${escapeHtml(t.principles.title)}</h2>
          <p class="section-subtitle" data-i18n="principles.subtitle">${escapeHtml(t.principles.subtitle)}</p>
        </div>

        <div class="principles-grid" id="principles-grid">
${principlesHtml}
        </div>
      </div>
    </section>

    <section class="section section-media" id="media">
      <div class="container media-layout">
        <div class="media-showcase reveal">
          <span class="section-eyebrow section-eyebrow--light" data-i18n="media.eyebrow">${escapeHtml(t.media.eyebrow)}</span>
          <h2 class="section-title section-title--light" data-i18n="media.title">${escapeHtml(t.media.title)}</h2>
          <p class="section-subtitle section-subtitle--light" data-i18n="media.subtitle">${escapeHtml(t.media.subtitle)}</p>

          <div class="channel-card" id="channel-card">
            <div class="channel-card-top">
              <div class="channel-avatar" aria-hidden="true">
                ${brandMarkSvg}
              </div>
              <div>
                <h3 class="channel-name" data-i18n="media.cardTitle">${escapeHtml(t.media.cardTitle)}</h3>
                <span class="channel-handle js-youtube-handle">${escapeHtml(config.youtubeHandle || '@armat.armenia')}</span>
              </div>
              <span class="live-badge" aria-hidden="true">YouTube</span>
            </div>
            <p class="channel-desc" data-i18n="media.cardDesc">${escapeHtml(t.media.cardDesc)}</p>
            <div class="channel-actions">
              <a
                href="${escapeHtml(safeYoutubeUrl)}"
                class="btn btn-primary js-youtube-link"
                target="_blank"
                rel="noopener noreferrer"
              >
                <svg class="icon-yt" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" />
                </svg>
                <span data-i18n="media.subscribeBtn">${escapeHtml(t.media.subscribeBtn)}</span>
              </a>
              <a
                href="${escapeHtml(safeTelegramUrl)}"
                class="btn btn-outline-light js-telegram-link"
                target="_blank"
                rel="noopener noreferrer"
              >
                <svg class="icon-tg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z" />
                </svg>
                <span data-i18n="media.telegramBtn">${escapeHtml(t.media.telegramBtn)}</span>
              </a>
            </div>
            <div class="channel-social-row">
              <a
                href="${escapeHtml(safeTiktokUrl)}"
                class="social-pill js-tiktok-link"
                target="_blank"
                rel="noopener noreferrer"
              >
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.7a8.18 8.18 0 0 0 4.76 1.52v-3.4a4.85 4.85 0 0 1-1-.13Z" />
                </svg>
                <span>TikTok · <span class="js-tiktok-handle">${escapeHtml(config.tiktokHandle || '@armat.armenia')}</span></span>
              </a>
              <a
                href="${escapeHtml(safeFacebookUrl)}"
                class="social-pill js-facebook-link"
                target="_blank"
                rel="noopener noreferrer"
              >
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.33-.04-1.56-.14-2.86-.14-2.72 0-4.64 1.66-4.64 4.7v2.8H7v4h3V22h4v-8.5Z" />
                </svg>
                <span>Facebook · <span class="js-facebook-handle">${escapeHtml(config.facebookHandle || 'ArmatLIVE')}</span></span>
              </a>
            </div>
          </div>

          <div class="video-embed-container" id="video-embed-container" hidden></div>
        </div>

        <div class="media-formats reveal">
          <h3 class="formats-heading" data-i18n="media.formatsTitle">${escapeHtml(t.media.formatsTitle)}</h3>
          <div class="formats-list" id="formats-list">
${formatsHtml}
          </div>
        </div>
      </div>
    </section>

    <section class="section section-news" id="news">
      <div class="container">
        <div class="news-header-row reveal">
          <div class="section-header">
            <span class="section-eyebrow" data-i18n="news.eyebrow">${escapeHtml(t.news.eyebrow)}</span>
            <h2 class="section-title" data-i18n="news.title">${escapeHtml(t.news.title)}</h2>
            <p class="section-subtitle" data-i18n="news.subtitle">${escapeHtml(t.news.subtitle)}</p>
          </div>

          <div class="news-filters" role="group">
            <button type="button" class="news-filter-btn active" data-filter="all" data-i18n="news.filterAll">${escapeHtml(t.news.filterAll)}</button>
            <button type="button" class="news-filter-btn" data-filter="statement" data-i18n="news.tags.statement">${escapeHtml(t.news.tags.statement)}</button>
            <button type="button" class="news-filter-btn" data-filter="video" data-i18n="news.tags.video">${escapeHtml(t.news.tags.video)}</button>
            <button type="button" class="news-filter-btn" data-filter="event" data-i18n="news.tags.event">${escapeHtml(t.news.tags.event)}</button>
            <button type="button" class="news-filter-btn" data-filter="initiative" data-i18n="news.tags.initiative">${escapeHtml(t.news.tags.initiative)}</button>
          </div>
        </div>

        <div class="news-grid" id="news-grid" data-secondary-cols="${secondaryNewsCols}">
${newsCardsHtml}
        </div>

        <div class="news-more-wrap" id="news-more-wrap" hidden>
          <button type="button" class="btn btn-outline-dark" id="news-more-btn" data-i18n="news.showAll">${escapeHtml(t.news.showAll)}</button>
        </div>
      </div>
    </section>

    <section class="section section-participate" id="participate">
      <div class="container participate-grid">
        <div class="participate-info reveal">
          <span class="section-eyebrow" data-i18n="participate.eyebrow">${escapeHtml(t.participate.eyebrow)}</span>
          <h2 class="section-title" data-i18n="participate.title">${escapeHtml(t.participate.title)}</h2>
          <p class="section-subtitle" data-i18n="participate.subtitle">${escapeHtml(t.participate.subtitle)}</p>

          <div class="channels-box">
            <h3 class="channels-box-title" data-i18n="participate.channelsTitle">${escapeHtml(t.participate.channelsTitle)}</h3>
            <p class="channels-box-desc" data-i18n="participate.channelsDesc">${escapeHtml(t.participate.channelsDesc)}</p>

            <div class="channel-links-list">
              <a href="${escapeHtml(safeYoutubeUrl)}" class="contact-card js-youtube-link" target="_blank" rel="noopener noreferrer">
                <span class="contact-icon contact-icon--yt" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" />
                  </svg>
                </span>
                <span class="contact-meta">
                  <span class="contact-label" data-i18n="participate.youtubeLabel">${escapeHtml(t.participate.youtubeLabel)}</span>
                  <span class="contact-value js-youtube-handle">${escapeHtml(config.youtubeHandle || '@armat.armenia')}</span>
                </span>
                <span class="contact-arrow" aria-hidden="true">→</span>
              </a>

              <a href="${escapeHtml(safeTiktokUrl)}" class="contact-card js-tiktok-link" target="_blank" rel="noopener noreferrer">
                <span class="contact-icon contact-icon--tt" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.7a8.18 8.18 0 0 0 4.76 1.52v-3.4a4.85 4.85 0 0 1-1-.13Z" />
                  </svg>
                </span>
                <span class="contact-meta">
                  <span class="contact-label" data-i18n="participate.tiktokLabel">${escapeHtml(t.participate.tiktokLabel || 'TikTok')}</span>
                  <span class="contact-value js-tiktok-handle">${escapeHtml(config.tiktokHandle || '@armat.armenia')}</span>
                </span>
                <span class="contact-arrow" aria-hidden="true">→</span>
              </a>

              <a href="${escapeHtml(safeFacebookUrl)}" class="contact-card js-facebook-link" target="_blank" rel="noopener noreferrer">
                <span class="contact-icon contact-icon--fb" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.33-.04-1.56-.14-2.86-.14-2.72 0-4.64 1.66-4.64 4.7v2.8H7v4h3V22h4v-8.5Z" />
                  </svg>
                </span>
                <span class="contact-meta">
                  <span class="contact-label" data-i18n="participate.facebookLabel">${escapeHtml(t.participate.facebookLabel || 'Facebook')}</span>
                  <span class="contact-value js-facebook-handle">${escapeHtml(config.facebookHandle || 'ArmatLIVE')}</span>
                </span>
                <span class="contact-arrow" aria-hidden="true">→</span>
              </a>

              <a href="${escapeHtml(safeTelegramUrl)}" class="contact-card js-telegram-link" target="_blank" rel="noopener noreferrer">
                <span class="contact-icon contact-icon--tg" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z" />
                  </svg>
                </span>
                <span class="contact-meta">
                  <span class="contact-label" data-i18n="participate.telegramLabel">${escapeHtml(t.participate.telegramLabel)}</span>
                  <span class="contact-value js-telegram-handle">${escapeHtml(config.telegramHandle || '@armat_armenia')}</span>
                </span>
                <span class="contact-arrow" aria-hidden="true">→</span>
              </a>

              <div class="contact-card contact-card--email">
                <span class="contact-icon contact-icon--mail" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="5" width="18" height="14" rx="2.5" />
                    <path d="m4.2 7.5 7.8 5.6 7.8-5.6" />
                  </svg>
                </span>
                <span class="contact-meta">
                  <span class="contact-label" data-i18n="participate.emailLabel">${escapeHtml(t.participate.emailLabel)}</span>
                  <a href="mailto:${escapeHtml(safeEmail)}" class="contact-value js-email-link js-email-text">${escapeHtml(safeEmail)}</a>
                </span>
                <button type="button" class="copy-btn" id="copy-email-btn" data-i18n="participate.copyEmail">${escapeHtml(t.participate.copyEmail)}</button>
              </div>
            </div>
          </div>
        </div>

        <div class="participate-form-wrap reveal" id="participate-form-wrap">
          <form class="idea-form" id="join-form">
            <div class="form-header-bar">
              <h3 class="form-title" data-i18n="participate.formTitle">${escapeHtml(t.participate.formTitle)}</h3>
              <span class="form-progress-meta">
                <span data-i18n="participate.progressLabel">${escapeHtml(t.participate.progressLabel || 'Готовность')}</span>: <strong id="form-progress-pct">20%</strong>
              </span>
            </div>
            <div class="form-progress-track" aria-hidden="true">
              <div class="form-progress-fill" id="form-progress-fill"></div>
            </div>

            <div class="form-field">
              <label data-i18n="participate.roleLabel">${escapeHtml(t.participate.roleLabel)}</label>
              <input type="hidden" id="input-role" name="role" value="0" />
              <div class="role-selector-grid" id="role-selector-grid">
                ${roleCardsHtml}
              </div>
              <div class="role-hint-box" id="role-hint-text">${escapeHtml(initialRoleHint)}</div>
            </div>

            <div class="form-row-2">
              <div class="form-field">
                <label for="input-name" data-i18n="participate.nameLabel">${escapeHtml(t.participate.nameLabel)}</label>
                <input
                  type="text"
                  id="input-name"
                  name="name"
                  maxlength="120"
                  required
                  data-i18n-placeholder="participate.namePlaceholder"
                  placeholder="${escapeHtml(t.participate.namePlaceholder)}"
                />
              </div>

              <div class="form-field">
                <label for="input-city" data-i18n="participate.cityLabel">${escapeHtml(t.participate.cityLabel)}</label>
                <input
                  type="text"
                  id="input-city"
                  name="city"
                  maxlength="120"
                  required
                  data-i18n-placeholder="participate.cityPlaceholder"
                  placeholder="${escapeHtml(t.participate.cityPlaceholder)}"
                />
              </div>
            </div>

            <div class="form-field">
              <label for="input-contact" data-i18n="participate.contactLabel">${escapeHtml(t.participate.contactLabel)}</label>
              <input
                type="text"
                id="input-contact"
                name="contact"
                maxlength="160"
                required
                data-i18n-placeholder="participate.contactPlaceholder"
                placeholder="${escapeHtml(t.participate.contactPlaceholder)}"
              />
            </div>

            <div class="form-field">
              <label for="input-message" data-i18n="participate.messageLabel">${escapeHtml(t.participate.messageLabel)}</label>
              <textarea
                id="input-message"
                name="message"
                rows="3"
                maxlength="2000"
                required
                data-i18n-placeholder="participate.messagePlaceholder"
                placeholder="${escapeHtml(t.participate.messagePlaceholder)}"
              ></textarea>
            </div>

            <label class="form-checkbox">
              <input type="checkbox" id="input-consent" name="consent" required />
              <span data-i18n="participate.consentLabel">${escapeHtml(t.participate.consentLabel)}</span>
            </label>

            <div class="privacy-trigger-wrap">
              <button type="button" class="privacy-link-btn js-open-privacy" data-i18n="participate.privacyLink">${escapeHtml(t.participate.privacyLink)}</button>
            </div>

            <input type="checkbox" name="botcheck" id="input-botcheck" tabindex="-1" autocomplete="off" class="form-honeypot" aria-hidden="true" />

            <div class="form-error" id="form-error" hidden></div>

            <button type="submit" class="btn btn-primary btn-full" id="join-submit-btn" data-i18n="participate.submitBtn">
              ${escapeHtml(t.participate.submitBtn)}
            </button>
          </form>

          <div class="form-success" id="form-success" hidden>
            <div class="success-icon" aria-hidden="true">✓</div>
            <h3 id="success-title" data-i18n="participate.readyTitle">${escapeHtml(t.participate.readyTitle)}</h3>
            <p id="success-text" data-i18n="participate.readyText">${escapeHtml(t.participate.readyText)}</p>
            <pre class="application-preview" id="application-preview" hidden></pre>
            <div class="success-actions" id="success-fallback-actions">
              <button type="button" class="btn btn-primary" id="copy-application-btn" data-i18n="participate.copyAppBtn">
                ${escapeHtml(t.participate.copyAppBtn)}
              </button>
              <a
                href="${escapeHtml(safeTelegramUrl)}"
                class="btn btn-outline-dark js-telegram-link"
                id="telegram-send-btn"
                target="_blank"
                rel="noopener noreferrer"
                data-i18n="participate.openTelegramBtn"
              >
                ${escapeHtml(t.participate.openTelegramBtn)}
              </a>
              <a href="#" class="btn btn-outline-dark" id="mailto-generated-btn" data-i18n="participate.openMailBtn">
                ${escapeHtml(t.participate.openMailBtn)}
              </a>
            </div>
            <div class="success-reset">
              <button type="button" class="btn btn-outline-dark btn-sm" id="reset-form-btn" data-i18n="participate.resetBtn">
                ${escapeHtml(t.participate.resetBtn)}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="container footer-top">
      <div class="footer-brand">
        <a href="#top" class="brand brand--footer">
          <span class="brand-mark" aria-hidden="true">
            ${brandMarkSvg}
          </span>
          <span class="brand-text">
            <span class="brand-name" data-i18n="brand.name">${escapeHtml(t.brand.name)}</span>
            <span class="brand-sub" data-i18n="brand.sub">${escapeHtml(t.brand.sub)}</span>
          </span>
        </a>
        <p class="footer-desc" data-i18n="footer.desc">${escapeHtml(t.footer.desc)}</p>
      </div>

      <div class="footer-col">
        <h4 data-i18n="footer.navTitle">${escapeHtml(t.footer.navTitle)}</h4>
        <ul>
          <li><a href="#about" data-i18n="nav.about">${escapeHtml(t.nav.about)}</a></li>
          <li><a href="#principles" data-i18n="nav.principles">${escapeHtml(t.nav.principles)}</a></li>
          <li><a href="#media" data-i18n="nav.media">${escapeHtml(t.nav.media)}</a></li>
          <li><a href="#news" data-i18n="nav.news">${escapeHtml(t.nav.news)}</a></li>
          <li><a href="#participate" data-i18n="nav.join">${escapeHtml(t.nav.join)}</a></li>
        </ul>
      </div>

      <div class="footer-col">
        <h4 data-i18n="footer.connectTitle">${escapeHtml(t.footer.connectTitle)}</h4>
        <ul>
          <li>
            <a href="${escapeHtml(safeYoutubeUrl)}" class="js-youtube-link" target="_blank" rel="noopener noreferrer">
              YouTube (<span class="js-youtube-handle">${escapeHtml(config.youtubeHandle || '@armat.armenia')}</span>)
            </a>
          </li>
          <li>
            <a href="${escapeHtml(safeTiktokUrl)}" class="js-tiktok-link" target="_blank" rel="noopener noreferrer">
              TikTok (<span class="js-tiktok-handle">${escapeHtml(config.tiktokHandle || '@armat.armenia')}</span>)
            </a>
          </li>
          <li>
            <a href="${escapeHtml(safeFacebookUrl)}" class="js-facebook-link" target="_blank" rel="noopener noreferrer">
              Facebook (<span class="js-facebook-handle">${escapeHtml(config.facebookHandle || 'ArmatLIVE')}</span>)
            </a>
          </li>
          <li>
            <a href="${escapeHtml(safeTelegramUrl)}" class="js-telegram-link" target="_blank" rel="noopener noreferrer">
              Telegram (<span class="js-telegram-handle">${escapeHtml(config.telegramHandle || '@armat_armenia')}</span>)
            </a>
          </li>
          <li>
            <a href="mailto:${escapeHtml(safeEmail)}" class="js-email-link js-email-text">${escapeHtml(safeEmail)}</a>
          </li>
          <li>
            <button type="button" class="footer-link-btn js-open-privacy" data-i18n="footer.privacy">${escapeHtml(t.footer.privacy)}</button>
          </li>
        </ul>
      </div>

      <div class="footer-col footer-lang">
        ${renderLangSwitcher(page, 'lang-switcher--footer')}
      </div>
    </div>

    <div class="container footer-bottom">
      <p data-i18n="footer.rights">${escapeHtml(t.footer.rights)}</p>${config.heroCredit ? `\n      <p class="footer-credit">${escapeHtml(config.heroCredit)}</p>` : ''}
    </div>
  </footer>

  <dialog class="privacy-dialog" id="privacy-dialog" aria-labelledby="privacy-dialog-title">
    <h3 id="privacy-dialog-title" data-i18n="privacy.title">${escapeHtml(t.privacy.title)}</h3>
    <p data-i18n="privacy.intro">${escapeHtml(t.privacy.intro)}</p>
    <ul id="privacy-points">
      ${t.privacy.points.map((pt) => `<li>${escapeHtml(pt)}</li>`).join('\n      ')}
    </ul>
    <button type="button" class="btn btn-primary btn-sm" id="privacy-close-btn" data-i18n="privacy.close">${escapeHtml(t.privacy.close)}</button>
  </dialog>

  <script src="${p}${versioned('config.js')}"></script>
  <script src="${p}${versioned('i18n.js')}"></script>
  <script src="${p}${versioned('main.js')}"></script>
</body>
</html>
`;
}

function newsSlug(item) {
  return String(item.id || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
}

const langHomePath = { ru: '/', hy: '/hy/', en: '/en/' };
const langLocales = { ru: 'ru-RU', hy: 'hy-AM', en: 'en-US' };
const newsUi = {
  ru: { back: '← Все новости', home: 'На главную', join: 'Вступить в движение', source: 'Перейти по ссылке', share: 'Поделиться:' },
  hy: { back: '← Բոլոր նորությունները', home: 'Գլխավոր էջ', join: 'Միանալ շարժմանը', source: 'Անցնել հղումով', share: 'Կիսվել՝' },
  en: { back: '← All news', home: 'Home', join: 'Join the Movement', source: 'Open link', share: 'Share:' }
};

function newsPagePath(lang, item) {
  return `${langHomePath[lang]}news/${newsSlug(item)}/`;
}

function renderNewsPage(lang, item) {
  const t = translations[lang];
  const ui = newsUi[lang];
  const loc = item.translations?.[lang] || item.translations?.ru || item.translations?.en || {};
  const depth = lang === 'ru' ? '../../' : '../../../';
  const homeHref = depth + (lang === 'ru' ? '' : `${lang}/`);
  const canonicalUrl = `${baseSiteUrl}${newsPagePath(lang, item)}`;
  const coverRel = item.cover && fs.existsSync(path.join(rootDir, item.cover)) ? item.cover : '';
  const ogImageUrl = `${baseSiteUrl}/${coverRel || ogDefaultRel || heroAssetRel}`;
  const bodyHtml = markdownToHtml(loc.body || '');
  const shareText = encodeURIComponent(loc.title || '');
  const shareUrl = encodeURIComponent(canonicalUrl);
  const tagLabel = (t.news?.tags && t.news.tags[item.tag]) || item.tag || '';
  const d = new Date(`${item.date}T00:00:00`);
  const dateText = Number.isNaN(d.getTime())
    ? item.date || ''
    : new Intl.DateTimeFormat(langLocales[lang], { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  const title = `${loc.title || ''} — ${t.brand.name}`;
  const description = String(loc.summary || '').slice(0, 300);

  const link = String(item.link || '');
  let ctaHtml = '';
  if (/^https?:\/\//.test(link)) {
    const isYoutube = /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(link);
    ctaHtml = `<a class="btn btn-primary" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(isYoutube ? t.hero.secondaryCta : ui.source)}</a>`;
  } else {
    ctaHtml = `<a class="btn btn-primary" href="${homeHref}#participate">${escapeHtml(ui.join)}</a>`;
  }

  const hreflangLinks = ['ru', 'hy', 'en']
    .map((l) => `  <link rel="alternate" hreflang="${l}" href="${baseSiteUrl}${newsPagePath(l, item)}" />`)
    .concat(`  <link rel="alternate" hreflang="x-default" href="${baseSiteUrl}${newsPagePath('ru', item)}" />`)
    .join('\n');

  const switcher = ['hy', 'ru', 'en']
    .map((l) => {
      const label = l === 'hy' ? 'ՀԱՅ' : l === 'ru' ? 'РУС' : 'ENG';
      const href = depth + (l === 'ru' ? '' : `${l}/`) + `news/${newsSlug(item)}/`;
      return `<a class="article-lang${l === lang ? ' is-current' : ''}" href="${href}" hreflang="${l}"${l === lang ? ' aria-current="page"' : ''}>${label}</a>`;
    })
    .join('');

  const schema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: loc.title || '',
    description,
    datePublished: item.date || undefined,
    dateModified: item.date || undefined,
    inLanguage: lang,
    mainEntityOfPage: canonicalUrl,
    image: [ogImageUrl],
    author: { '@type': 'Organization', name: t.brand.name, url: `${baseSiteUrl}/` },
    publisher: { '@id': `${baseSiteUrl}/#organization`, '@type': 'Organization', name: t.brand.name }
  }, null, 2).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${escapeHtml(publicCsp)}" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="canonical" href="${canonicalUrl}" />
${hreflangLinks}
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="${escapeHtml(t.brand.name)}" />
  <meta property="og:url" content="${canonicalUrl}" />
  <meta property="og:title" content="${escapeHtml(loc.title || '')}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${ogImageUrl}" />
  <meta name="twitter:image" content="${ogImageUrl}" />
  <meta property="article:published_time" content="${escapeHtml(item.date || '')}" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="icon" href="${depth}favicon.ico" sizes="any" />
  <link rel="apple-touch-icon" sizes="180x180" href="${depth}apple-touch-icon.png" />
  <link rel="stylesheet" href="${depth}${versioned('assets/fonts.css')}" />
  <link rel="stylesheet" href="${depth}${versioned('styles.css')}" />
  <script type="application/ld+json">
${schema}
  </script>${analyticsTag}
</head>
<body class="article-body">
  <header class="article-header">
    <div class="container article-header-inner">
      <a class="article-brand" href="${homeHref}">${escapeHtml(t.brand.name)}<span>${escapeHtml(t.brand.sub)}</span></a>
      <nav class="article-langs" aria-label="Language">${switcher}</nav>
    </div>
  </header>
  <main class="container article-main" id="main-content">
    <a class="article-back" href="${homeHref}#news">${escapeHtml(ui.back)}</a>
    <article class="article-card">
      <div class="news-meta">
        <span class="news-tag news-tag--${escapeHtml(item.tag || 'statement')}"><span class="news-tag-dot" aria-hidden="true"></span>${escapeHtml(tagLabel)}</span>
        <time class="news-date" datetime="${escapeHtml(item.date || '')}">${escapeHtml(dateText)}</time>
      </div>
      <h1 class="article-title">${escapeHtml(loc.title || '')}</h1>
      <p class="article-lead">${escapeHtml(loc.summary || '')}</p>${coverRel ? `
      <figure class="article-cover"><img src="${depth}${escapeHtml(preferWebp(coverRel))}" alt="" width="1200" height="630" decoding="async" /></figure>` : ''}${bodyHtml ? `
      <div class="article-content">
${bodyHtml}
      </div>` : ''}
      <div class="article-actions">
        ${ctaHtml}
        <a class="btn btn-outline-dark" href="${homeHref}">${escapeHtml(ui.home)}</a>
      </div>
      <div class="article-share">
        <span>${escapeHtml(ui.share)}</span>
        <a href="https://t.me/share/url?url=${shareUrl}&amp;text=${shareText}" target="_blank" rel="noopener noreferrer">Telegram</a>
        <a href="https://wa.me/?text=${shareText}%20${shareUrl}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <a href="https://www.facebook.com/sharer/sharer.php?u=${shareUrl}" target="_blank" rel="noopener noreferrer">Facebook</a>
        <a href="https://x.com/intent/post?url=${shareUrl}&amp;text=${shareText}" target="_blank" rel="noopener noreferrer">X</a>
      </div>
    </article>
  </main>
  <footer class="article-footer">
    <div class="container">${escapeHtml(t.footer.rights)}</div>
  </footer>
</body>
</html>
`;
}

function writeNewsPages() {
  for (const lang of ['ru', 'hy', 'en']) {
    const dir = path.join(rootDir, ...(lang === 'ru' ? ['news'] : [lang, 'news']));
    fs.rmSync(dir, { recursive: true, force: true });
    for (const item of news) {
      const outDir = path.join(dir, newsSlug(item));
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'index.html'), renderNewsPage(lang, item), 'utf8');
    }
  }
  console.log(`Generated: ${news.length * 3} news pages`);
}

function renderSitemap() {
  const today = new Date().toISOString().slice(0, 10);
  const alternates = [
    { hreflang: 'ru', href: `${baseSiteUrl}/` },
    { hreflang: 'hy', href: `${baseSiteUrl}/hy/` },
    { hreflang: 'en', href: `${baseSiteUrl}/en/` },
    { hreflang: 'x-default', href: `${baseSiteUrl}/` }
  ];

  const urls = pages
    .map((page) => {
      const loc = `${baseSiteUrl}${page.pathSuffix}`;
      const xhtmlLinks = alternates
        .map((alt) => `    <xhtml:link rel="alternate" hreflang="${alt.hreflang}" href="${alt.href}" />`)
        .join('\n');
      return `  <url>
    <loc>${loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${page.lang === 'ru' ? '1.0' : '0.9'}</priority>
${xhtmlLinks}
  </url>`;
    })
    .join('\n');

  const newsUrls = news
    .flatMap((item) =>
      ['ru', 'hy', 'en'].map((lang) => {
        const links = ['ru', 'hy', 'en']
          .map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${baseSiteUrl}${newsPagePath(l, item)}" />`)
          .join('\n');
        return `  <url>
    <loc>${baseSiteUrl}${newsPagePath(lang, item)}</loc>
    <lastmod>${item.date || today}</lastmod>
    <priority>0.6</priority>
${links}
  </url>`;
      })
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
${newsUrls}
</urlset>
`;
}

// llms.txt: a plain-Markdown summary of the site for AI assistants and AI search (GEO)
function renderLlmsTxt() {
  const en = translations.en;
  const ru = translations.ru;
  const hy = translations.hy;
  const principles = (en.principles?.items || [])
    .map((item) => `- **${item.title}**: ${item.text}`)
    .join('\n');
  const newsLines = news
    .map((item) => {
      const loc = item.translations?.en || item.translations?.ru || {};
      return `- [${loc.title || item.id}](${baseSiteUrl}${newsPagePath('en', item)}) (${item.date}): ${loc.summary || ''}`;
    })
    .join('\n');
  return `# ${en.brand.name} (${ru.brand.name} / ${hy.brand.name})

> ${en.meta.description}

${en.hero.subtitle}

The name "Armat" (Armenian: ${hy.brand.name}, Russian: ${ru.brand.name}) means "${en.brand.meaning.replace(/["“”]/g, '')}". The site is published in Armenian, Russian and English.

## Core principles

${principles}

## Pages

- [English](${baseSiteUrl}/en/): about the movement, principles, media, news, how to join
- [Русский](${baseSiteUrl}/): основная русская версия
- [Հայերեն](${baseSiteUrl}/hy/): հայերեն տարբերակ

## News

${newsLines}

## Contacts

- YouTube: ${config.youtubeUrl || ''}
- Telegram: ${config.telegramUrl || ''}
- Email: ${safeEmail}
`;
}

function render404Html() {
  const basePath = new URL(baseSiteUrl).pathname.replace(/\/+$/, '') + '/';
  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${escapeHtml(publicCsp)}" />
  <title>404 — АРМАТ / ԱՐՄԱՏ / ARMAT</title>
  <meta name="robots" content="noindex" />
  <link rel="icon" href="${basePath}favicon.ico" sizes="any" />
  <link rel="apple-touch-icon" sizes="180x180" href="${basePath}apple-touch-icon.png" />
  <link rel="stylesheet" href="${basePath}${versioned('assets/fonts.css')}" />
  <link rel="stylesheet" href="${basePath}${versioned('styles.css')}" />
</head>
<body>
  <main class="not-found-main">
    <div class="not-found-card">
      <span class="not-found-code">404</span>
      <h1>Страница не найдена / Էջը չի գտնվել</h1>
      <p>
        Возможно, ссылка устарела или в адресе есть опечатка. Выберите нужную языковую версию сайта «Армат» ниже.
      </p>
      <div class="not-found-actions">
        <a href="${basePath}" class="btn btn-primary">Русская версия</a>
        <a href="${basePath}hy/" class="btn btn-outline-light">Հայերեն</a>
        <a href="${basePath}en/" class="btn btn-outline-light">English</a>
      </div>
    </div>
  </main>
</body>
</html>
`;
}

function renderRobots() {
  return `User-agent: *
Allow: /
Disallow: /scripts/
Disallow: /admin/

Sitemap: ${baseSiteUrl}/sitemap.xml
`;
}

const generatedConfig = {
  siteUrl: baseSiteUrl,
  githubRepo: 'Messer1337/armat-site',
  githubBranch: 'main',
  defaultLang: config.defaultLang || 'ru',
  youtubeUrl: config.youtubeUrl || '',
  youtubeHandle: config.youtubeHandle || '',
  tiktokUrl: config.tiktokUrl || '',
  tiktokHandle: config.tiktokHandle || '',
  facebookUrl: config.facebookUrl || '',
  facebookHandle: config.facebookHandle || '',
  telegramUrl: config.telegramUrl || '',
  telegramHandle: config.telegramHandle || '',
  email: config.email || '',
  featuredYoutubeVideoId: config.featuredYoutubeVideoId || '',
  formEndpoint: config.formEndpoint || '',
  web3formsKey: config.web3formsKey || ''
};

fs.writeFileSync(
  path.join(rootDir, 'config.js'),
  `window.ARMAT_CONFIG = ${JSON.stringify(generatedConfig, null, 2)};\n`,
  'utf8'
);
console.log('Generated: config.js');

function translationsForClient() {
  const copy = JSON.parse(JSON.stringify(translations));
  for (const t of Object.values(copy)) {
    (t?.principles?.items || []).forEach((item) => {
      if (item.image) item.image = preferWebp(String(item.image).replace(/^\/+/, ''));
    });
  }
  return copy;
}

fs.writeFileSync(
  path.join(rootDir, 'i18n.js'),
  `window.ARMAT_TRANSLATIONS = ${JSON.stringify(translationsForClient(), null, 2)};\n`,
  'utf8'
);
console.log('Generated: i18n.js');

fs.writeFileSync(
  path.join(rootDir, 'data', 'news.json'),
  JSON.stringify(
    news.map((item) => ({
      ...item,
      translations: Object.fromEntries(
        Object.entries(item.translations || {}).map(([l, v]) => [l, { title: v?.title || '', summary: v?.summary || '' }])
      )
    })),
    null,
    2
  ) + '\n',
  'utf8'
);
console.log('Generated: data/news.json');

const cnamePath = path.join(rootDir, 'CNAME');
const cleanDomain = String(config.customDomain || '').replace(/^https?:\/\//, '').replace(/\/+$/, '').trim();
if (cleanDomain) {
  fs.writeFileSync(cnamePath, `${cleanDomain}\n`, 'utf8');
  console.log('Generated: CNAME');
} else if (fs.existsSync(cnamePath)) {
  fs.unlinkSync(cnamePath);
  console.log('Removed: CNAME');
}

for (const page of pages) {
  const outPath = path.join(rootDir, page.outFile);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, renderHtml(page), 'utf8');
  console.log('Generated:', page.outFile);
}

writeNewsPages();

fs.writeFileSync(path.join(rootDir, 'llms.txt'), renderLlmsTxt(), 'utf8');
console.log('Generated: llms.txt');

fs.writeFileSync(path.join(rootDir, '404.html'), render404Html(), 'utf8');
console.log('Generated: 404.html');

fs.writeFileSync(path.join(rootDir, 'sitemap.xml'), renderSitemap(), 'utf8');
console.log('Generated: sitemap.xml');

fs.writeFileSync(path.join(rootDir, 'robots.txt'), renderRobots(), 'utf8');
console.log('Generated: robots.txt');

const adminConfigPath = path.join(rootDir, 'admin', 'config.yml');
if (fs.existsSync(adminConfigPath)) {
  const adminYml = fs.readFileSync(adminConfigPath, 'utf8');
  const authUrl = /^https:\/\/[^\s"']+$/.test(String(config.cmsAuthUrl || '').trim()) ? String(config.cmsAuthUrl).trim().replace(/\/+$/, '') : '';
  let updatedYml = adminYml.replace(/^site_url:\s*".*"$/m, `site_url: "${baseSiteUrl}"`);
  updatedYml = updatedYml.replace(/^  base_url:.*\n/m, '');
  if (authUrl) updatedYml = updatedYml.replace(/^(  branch: .*\n)/m, `$1  base_url: "${authUrl}"\n`);
  if (updatedYml !== adminYml) {
    fs.writeFileSync(adminConfigPath, updatedYml, 'utf8');
    console.log('Updated: admin/config.yml (site_url / base_url)');
  }
}
