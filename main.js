(function () {
  const config = window.ARMAT_CONFIG || {};
  const translations = window.ARMAT_TRANSLATIONS || {};
  const supportedLangs = ['hy', 'ru', 'en'];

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

  // Analytics hook: works with whichever cookie-free provider the build injected
  // (data/settings.json -> analytics). Does nothing when analytics is off.
  function trackEvent(name) {
    try {
      if (window.goatcounter && typeof window.goatcounter.count === 'function') {
        window.goatcounter.count({ path: name, title: name, event: true });
      } else if (typeof window.plausible === 'function') {
        window.plausible(name);
      } else if (window.umami && typeof window.umami.track === 'function') {
        window.umami.track(name);
      }
    } catch (_) {
      // analytics must never break the page
    }
  }

  function getNestedValue(obj, path) {
    return path.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : null), obj);
  }

  function detectInitialLang() {
    const params = new URLSearchParams(window.location.search);
    const urlLang = params.get('lang');
    if (urlLang && supportedLangs.includes(urlLang)) {
      return urlLang;
    }
    const htmlLang = (document.documentElement.lang || '').toLowerCase();
    if (supportedLangs.includes(htmlLang)) {
      return htmlLang;
    }
    if (config.defaultLang && supportedLangs.includes(config.defaultLang)) {
      return config.defaultLang;
    }
    return 'ru';
  }

  let currentLang = detectInitialLang();

  function applyConfig() {
    const ytUrl = sanitizeUrl(config.youtubeUrl) || 'https://www.youtube.com/@armat.armenia';
    const ttUrl = sanitizeUrl(config.tiktokUrl) || 'https://www.tiktok.com/@armat.armenia';
    const fbUrl = sanitizeUrl(config.facebookUrl) || 'https://www.facebook.com/ArmatLIVE/';
    const tgUrl = sanitizeUrl(config.telegramUrl) || 'https://t.me';
    const rawEmail = String(config.email || 'contact@armat.am').trim();
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : 'contact@armat.am';

    document.querySelectorAll('.js-youtube-link').forEach((el) => {
      el.href = ytUrl;
    });
    document.querySelectorAll('.js-youtube-handle').forEach((el) => {
      el.textContent = config.youtubeHandle || '@armat.armenia';
    });

    document.querySelectorAll('.js-tiktok-link').forEach((el) => {
      el.href = ttUrl;
    });
    document.querySelectorAll('.js-tiktok-handle').forEach((el) => {
      el.textContent = config.tiktokHandle || '@armat.armenia';
    });

    document.querySelectorAll('.js-facebook-link').forEach((el) => {
      el.href = fbUrl;
    });
    document.querySelectorAll('.js-facebook-handle').forEach((el) => {
      el.textContent = config.facebookHandle || 'ArmatLIVE';
    });

    document.querySelectorAll('.js-telegram-link').forEach((el) => {
      el.href = tgUrl;
    });
    document.querySelectorAll('.js-telegram-handle').forEach((el) => {
      el.textContent = config.telegramHandle || '@armat_armenia';
    });

    document.querySelectorAll('.js-email-link').forEach((el) => {
      el.href = `mailto:${email}`;
    });
    document.querySelectorAll('.js-email-text').forEach((el) => {
      el.textContent = email;
    });

    const embedContainer = document.getElementById('video-embed-container');
    if (embedContainer && config.featuredYoutubeVideoId) {
      const safeId = String(config.featuredYoutubeVideoId).replace(/[^a-zA-Z0-9_-]/g, '');
      if (safeId) {
        embedContainer.hidden = false;
        const iframe = document.createElement('iframe');
        iframe.src = `https://www.youtube-nocookie.com/embed/${safeId}`;
        iframe.title = 'Armat YouTube';
        iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
        iframe.allowFullscreen = true;
        iframe.loading = 'lazy';
        embedContainer.innerHTML = '';
        embedContainer.appendChild(iframe);
      }
    }
  }

  function renderDynamicLists(t) {
    const principlesGrid = document.getElementById('principles-grid');
    const prefix = document.documentElement.getAttribute('data-asset-prefix') || '';
    const defaultImgs = [
      'assets/principles/heritage.jpg',
      'assets/principles/sovereignty.jpg',
      'assets/principles/defense.jpg'
    ];
    if (principlesGrid && Array.isArray(t.principles?.items)) {
      principlesGrid.innerHTML = '';
      t.principles.items.forEach((item, index) => {
        const card = document.createElement('article');
        card.className = 'principle-card';

        const media = document.createElement('div');
        media.className = 'principle-media';
        const img = document.createElement('img');
        const rawImg = String(item.image || defaultImgs[index] || defaultImgs[0]).replace(/^\/+/, '').replace(/\.\./g, '');
        img.src = `${prefix}${rawImg}`;
        img.alt = item.title || '';
        img.loading = 'lazy';
        img.width = 1200;
        img.height = 675;

        const badge = document.createElement('div');
        badge.className = 'principle-badge-overlay';
        const numSpan = document.createElement('span');
        numSpan.className = 'principle-badge-num';
        numSpan.textContent = item.num || '';
        const tagSpan = document.createElement('span');
        tagSpan.textContent = item.tag || '';
        badge.appendChild(numSpan);
        badge.appendChild(tagSpan);

        media.appendChild(img);
        media.appendChild(badge);

        const body = document.createElement('div');
        body.className = 'principle-body';
        const h3 = document.createElement('h3');
        h3.textContent = item.title || '';
        const p = document.createElement('p');
        p.textContent = item.text || '';
        body.appendChild(h3);
        body.appendChild(p);

        card.appendChild(media);
        card.appendChild(body);
        principlesGrid.appendChild(card);
      });
    }

    const formatsList = document.getElementById('formats-list');
    if (formatsList && Array.isArray(t.media?.formats)) {
      formatsList.innerHTML = '';
      t.media.formats.forEach((item, index) => {
        const row = document.createElement('div');
        row.className = 'format-item';

        const iconWrap = document.createElement('div');
        iconWrap.className = 'format-icon';
        iconWrap.setAttribute('aria-hidden', 'true');
        iconWrap.insertAdjacentHTML('beforeend', formatIcons[index] || formatIcons[0]);

        const textWrap = document.createElement('div');
        const h4 = document.createElement('h4');
        h4.textContent = item.title || '';
        const p = document.createElement('p');
        p.textContent = item.desc || '';
        textWrap.appendChild(h4);
        textWrap.appendChild(p);

        row.appendChild(iconWrap);
        row.appendChild(textWrap);
        formatsList.appendChild(row);
      });
    }

    const roleInput = document.getElementById('input-role');
    const roleGrid = document.getElementById('role-selector-grid');
    const roleHint = document.getElementById('role-hint-text');
    const roleCardsData = Array.isArray(t.participate?.roleCards)
      ? t.participate.roleCards
      : (t.participate?.roles || []).map((r) => ({ title: r, desc: '', hint: '' }));

    if (roleGrid && roleCardsData.length) {
      const selectedIdx = roleInput ? Math.min(Number(roleInput.value) || 0, roleCardsData.length - 1) : 0;
      if (roleInput) roleInput.value = String(selectedIdx);
      roleGrid.innerHTML = '';
      roleCardsData.forEach((rc, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `role-option-card${idx === selectedIdx ? ' active' : ''}`;
        btn.setAttribute('data-role-idx', String(idx));
        btn.setAttribute('aria-pressed', String(idx === selectedIdx));

        const top = document.createElement('span');
        top.className = 'role-option-top';
        const title = document.createElement('span');
        title.className = 'role-option-title';
        title.textContent = rc.title || '';
        const check = document.createElement('span');
        check.className = 'role-option-check';
        check.setAttribute('aria-hidden', 'true');
        check.textContent = '✓';
        top.appendChild(title);
        top.appendChild(check);

        const desc = document.createElement('span');
        desc.className = 'role-option-desc';
        desc.textContent = rc.desc || '';

        btn.appendChild(top);
        btn.appendChild(desc);
        roleGrid.appendChild(btn);
      });
      if (roleHint) {
        roleHint.textContent = roleCardsData[selectedIdx]?.hint || '';
      }
    }

    const privacyPoints = document.getElementById('privacy-points');
    if (privacyPoints && Array.isArray(t.privacy?.points)) {
      privacyPoints.innerHTML = '';
      t.privacy.points.forEach((pt) => {
        const li = document.createElement('li');
        li.textContent = pt;
        privacyPoints.appendChild(li);
      });
    }

    renderNews();
  }

  let newsItems = [];
  let activeNewsFilter = 'all';
  let showAllNews = false;

  function formatNewsDateParts(dateStr, lang) {
    if (!dateStr) return { full: '', day: '', monthYear: '' };
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return { full: dateStr, day: '', monthYear: dateStr };
    const locale = lang === 'hy' ? 'hy-AM' : lang === 'en' ? 'en-US' : 'ru-RU';
    try {
      return {
        full: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(d),
        day: String(d.getDate()).padStart(2, '0'),
        monthYear: new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric' }).format(d)
      };
    } catch (_) {
      return { full: dateStr, day: '', monthYear: dateStr };
    }
  }

  function sanitizeUrl(url) {
    if (!url) return '';
    const trimmed = String(url).trim();
    if (trimmed.startsWith('#') || trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
      return trimmed;
    }
    return '';
  }

  const arrowIconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M13.5 6.5 19 12l-5.5 5.5"/></svg>`;
  const featuredEmblemSvg = `<svg class="news-featured-emblem" viewBox="0 0 44 44" fill="none" aria-hidden="true"><circle cx="22" cy="22" r="16.5" stroke="#D4A359" stroke-opacity="0.45" stroke-width="1.2" stroke-dasharray="2.5 3.5"/><path d="M22 10v13" stroke="#E3B35B" stroke-width="2.4" stroke-linecap="round"/><path d="M22 23c0 6-5 9.5-10.5 11.5" stroke="#D96B27" stroke-width="2.4" stroke-linecap="round"/><path d="M22 23c0 6 5 9.5 10.5 11.5" stroke="#D96B27" stroke-width="2.4" stroke-linecap="round"/><path d="M22 23c-1.5 5-3.5 9-3.5 13.5" stroke="#C8553D" stroke-width="2" stroke-linecap="round"/><path d="M22 23c1.5 5 3.5 9 3.5 13.5" stroke="#C8553D" stroke-width="2" stroke-linecap="round"/><circle cx="22" cy="10.5" r="2.8" fill="#E3B35B"/></svg>`;

  // Each news item has its own static page: <lang root>news/<id>/
  function createNewsTitle(item, title) {
    const titleEl = document.createElement('h3');
    const slug = String(item.id || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
    if (!slug) {
      titleEl.textContent = title;
      return titleEl;
    }
    const prefix = document.documentElement.getAttribute('data-asset-prefix') || '';
    const langRoot = currentLang === 'ru' ? '' : `${currentLang}/`;
    const a = document.createElement('a');
    a.className = 'news-title-link';
    a.href = `${prefix}${langRoot}news/${slug}/`;
    a.textContent = title;
    titleEl.appendChild(a);
    return titleEl;
  }

  function createNewsMeta(item, tNews, dateParts) {
    const meta = document.createElement('div');
    meta.className = 'news-meta';

    const tagEl = document.createElement('span');
    tagEl.className = `news-tag news-tag--${item.tag || 'statement'}`;
    const dot = document.createElement('span');
    dot.className = 'news-tag-dot';
    dot.setAttribute('aria-hidden', 'true');
    tagEl.appendChild(dot);
    tagEl.appendChild(document.createTextNode((tNews.tags && tNews.tags[item.tag]) || item.tag || ''));
    meta.appendChild(tagEl);

    if (item.pinned && tNews.pinnedBadge) {
      const pinEl = document.createElement('span');
      pinEl.className = 'news-pinned';
      pinEl.textContent = `• ${tNews.pinnedBadge}`;
      meta.appendChild(pinEl);
    }

    const dateEl = document.createElement('time');
    dateEl.className = 'news-date';
    dateEl.dateTime = item.date || '';
    dateEl.textContent = dateParts.full;
    meta.appendChild(dateEl);
    return meta;
  }

  function createNewsLink(safeHref, tNews) {
    const linkEl = document.createElement('a');
    linkEl.className = 'news-link';
    linkEl.href = safeHref;
    if (safeHref.startsWith('http')) {
      linkEl.target = '_blank';
      linkEl.rel = 'noopener noreferrer';
    }
    const span = document.createElement('span');
    span.textContent = tNews.readMore || 'Подробнее';
    linkEl.appendChild(span);
    linkEl.insertAdjacentHTML('beforeend', arrowIconSvg);
    return linkEl;
  }

  function renderNews() {
    const grid = document.getElementById('news-grid');
    if (!grid || !newsItems.length) return;
    const tNews = translations[currentLang]?.news || {};
    const filtered = activeNewsFilter === 'all'
      ? newsItems
      : newsItems.filter((item) => item.tag === activeNewsFilter);

    const visibleLimit = showAllNews ? filtered.length : 5;
    const visible = filtered.slice(0, visibleLimit);
    const secondaryCount = Math.max(0, visible.length - 1);
    grid.setAttribute('data-secondary-cols', secondaryCount === 3 ? '3' : '2');

    grid.innerHTML = '';
    if (!visible.length) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'news-empty';
      emptyEl.textContent = tNews.empty || '';
      grid.appendChild(emptyEl);
    } else {
      visible.forEach((item, index) => {
        const loc = item.translations?.[currentLang] || item.translations?.ru || item.translations?.en || {};
        const dateParts = formatNewsDateParts(item.date, currentLang);
        const safeHref = sanitizeUrl(item.link);

        if (index === 0) {
          const card = document.createElement('article');
          card.className = 'news-card--featured';

          const body = document.createElement('div');
          body.className = 'news-featured-body';
          body.appendChild(createNewsMeta(item, tNews, dateParts));

          const titleEl = createNewsTitle(item, loc.title || '');
          const summaryEl = document.createElement('p');
          summaryEl.textContent = loc.summary || '';

          body.appendChild(titleEl);
          body.appendChild(summaryEl);
          if (safeHref) {
            body.appendChild(createNewsLink(safeHref, tNews));
          }

          const aside = document.createElement('div');
          aside.className = 'news-featured-aside';
          const dateBlock = document.createElement('div');
          dateBlock.className = 'news-featured-date-block';
          const dayEl = document.createElement('span');
          dayEl.className = 'news-featured-day';
          dayEl.textContent = dateParts.day;
          const myEl = document.createElement('span');
          myEl.className = 'news-featured-month';
          myEl.textContent = dateParts.monthYear;
          dateBlock.appendChild(dayEl);
          dateBlock.appendChild(myEl);

          aside.appendChild(dateBlock);
          aside.insertAdjacentHTML('beforeend', featuredEmblemSvg);

          card.appendChild(body);
          card.appendChild(aside);
          grid.appendChild(card);
          return;
        }

        const card = document.createElement('article');
        card.className = 'news-card';
        card.appendChild(createNewsMeta(item, tNews, dateParts));

        const titleEl = createNewsTitle(item, loc.title || '');
        const summaryEl = document.createElement('p');
        summaryEl.textContent = loc.summary || '';

        card.appendChild(titleEl);
        card.appendChild(summaryEl);
        if (safeHref) {
          card.appendChild(createNewsLink(safeHref, tNews));
        }

        grid.appendChild(card);
      });
    }

    const moreWrap = document.getElementById('news-more-wrap');
    const moreBtn = document.getElementById('news-more-btn');
    if (moreWrap && moreBtn) {
      if (filtered.length > 5) {
        moreWrap.hidden = false;
        moreBtn.textContent = showAllNews ? (tNews.showLess || 'Свернуть') : (tNews.showAll || 'Показать все');
      } else {
        moreWrap.hidden = true;
      }
    }
  }

  async function loadNewsFeed() {
    const grid = document.getElementById('news-grid');
    if (!grid) return;
    const prefix = document.documentElement.getAttribute('data-asset-prefix') || '';
    try {
      const res = await fetch(`${prefix}data/news.json?v=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (!Array.isArray(data)) return;
      newsItems = data
        .slice()
        .sort((a, b) => {
          if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
          return String(b.date || '').localeCompare(String(a.date || ''));
        });
      renderNews();
    } catch (_) {
      // Static pre-rendered news remain visible if offline/file://
    }
  }

  function setLanguage(lang) {
    if (!supportedLangs.includes(lang) || !translations[lang]) return;
    currentLang = lang;
    const t = translations[lang];

    document.documentElement.lang = lang;
    document.title = t.meta.title;

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute('content', t.meta.description);
    }

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      const val = getNestedValue(t, key);
      if (typeof val === 'string') {
        el.textContent = val;
      }
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      const val = getNestedValue(t, key);
      if (typeof val === 'string') {
        el.setAttribute('placeholder', val);
      }
    });

    document.querySelectorAll('.lang-btn').forEach((btn) => {
      const isMatch = btn.getAttribute('data-lang') === lang;
      btn.classList.toggle('active', isMatch);
      if (btn.hasAttribute('aria-pressed')) {
        btn.setAttribute('aria-pressed', String(isMatch));
      }
      if (isMatch) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });

    renderDynamicLists(t);
  }

  function setupInteractions() {
    document.documentElement.classList.add('js-ready');

    document.querySelectorAll('.lang-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const targetLang = btn.getAttribute('data-lang');
        if (btn.tagName === 'A' && btn.getAttribute('href')) {
          // Let anchor links navigate cleanly to static SEO pages (/hy/, /en/, ./)
          return;
        }
        e.preventDefault();
        setLanguage(targetLang);
      });
    });

    const header = document.getElementById('site-header');
    const onScroll = () => {
      if (!header) return;
      header.classList.toggle('scrolled', window.scrollY > 24);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    const menuToggle = document.getElementById('mobile-menu-toggle');
    const drawer = document.getElementById('mobile-drawer');
    if (menuToggle && drawer) {
      const toggleDrawer = (forceClose = false) => {
        const isOpen = forceClose ? true : menuToggle.getAttribute('aria-expanded') === 'true';
        const nextOpen = !isOpen;
        menuToggle.setAttribute('aria-expanded', String(nextOpen));
        drawer.hidden = !nextOpen;
        const t = translations[currentLang];
        menuToggle.setAttribute('aria-label', nextOpen ? t.nav.menuClose : t.nav.menuOpen);
      };

      menuToggle.addEventListener('click', () => toggleDrawer(false));
      drawer.querySelectorAll('a').forEach((link) => {
        link.addEventListener('click', () => toggleDrawer(true));
      });
    }

    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text);
      } catch (_) {
        const tmp = document.createElement('textarea');
        tmp.value = text;
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        document.body.removeChild(tmp);
      }
    }

    const copyBtn = document.getElementById('copy-email-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        const email = config.email || 'contact@armat.am';
        await copyText(email);
        const t = translations[currentLang];
        copyBtn.textContent = t.participate.copiedEmail;
        setTimeout(() => {
          copyBtn.textContent = translations[currentLang].participate.copyEmail;
        }, 2000);
      });
    }

    const form = document.getElementById('join-form');
    const submitBtn = document.getElementById('join-submit-btn');
    const formError = document.getElementById('form-error');
    const successBox = document.getElementById('form-success');
    const successTitle = document.getElementById('success-title');
    const successText = document.getElementById('success-text');
    const previewBox = document.getElementById('application-preview');
    const fallbackActions = document.getElementById('success-fallback-actions');
    const copyAppBtn = document.getElementById('copy-application-btn');
    const mailtoBtn = document.getElementById('mailto-generated-btn');
    const resetBtn = document.getElementById('reset-form-btn');
    let lastFormattedApplication = '';
    let lastSubmittedAt = 0;

    async function submitToConfiguredEndpoint(payload) {
      const safeEndpoint = sanitizeUrl(config.formEndpoint);
      if (safeEndpoint && safeEndpoint.startsWith('https://')) {
        const res = await fetch(safeEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error('Form endpoint error');
        return true;
      }
      if (config.web3formsKey) {
        const res = await fetch('https://api.web3forms.com/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            access_key: config.web3formsKey,
            subject: `[ARMAT][${payload.language.toUpperCase()}] Заявка на вступление — ${payload.name.slice(0, 80)}`,
            from_name: payload.name.slice(0, 80),
            botcheck: false,
            ...payload
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) throw new Error('Web3Forms error');
        return true;
      }
      return false;
    }

    const formWrap = document.getElementById('participate-form-wrap');
    const roleGridEl = document.getElementById('role-selector-grid');
    const roleInputEl = document.getElementById('input-role');
    const roleHintEl = document.getElementById('role-hint-text');
    const progressFill = document.getElementById('form-progress-fill');
    const progressPct = document.getElementById('form-progress-pct');

    function updateFormProgress() {
      if (!progressFill || !progressPct) return;
      let score = 20; // Role selected by default
      if (document.getElementById('input-name')?.value.trim()) score += 20;
      if (document.getElementById('input-city')?.value.trim()) score += 15;
      if (document.getElementById('input-contact')?.value.trim()) score += 20;
      if (document.getElementById('input-message')?.value.trim()) score += 15;
      if (document.getElementById('input-consent')?.checked) score += 10;
      progressFill.style.width = `${score}%`;
      progressPct.textContent = `${score}%`;
    }

    if (roleGridEl && roleInputEl) {
      roleGridEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.role-option-card');
        if (!btn) return;
        const idx = Number(btn.getAttribute('data-role-idx')) || 0;
        roleInputEl.value = String(idx);
        roleGridEl.querySelectorAll('.role-option-card').forEach((card) => {
          const isMatch = card === btn;
          card.classList.toggle('active', isMatch);
          card.setAttribute('aria-pressed', String(isMatch));
        });
        const roleCards = translations[currentLang]?.participate?.roleCards || [];
        if (roleHintEl && roleCards[idx]) {
          roleHintEl.textContent = roleCards[idx].hint || '';
        }
        updateFormProgress();
      });
    }

    document.querySelectorAll('a[href="#participate"]').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        if (!formWrap) return;
        setTimeout(() => {
          formWrap.classList.add('is-highlighted');
          document.getElementById('input-name')?.focus({ preventScroll: true });
          setTimeout(() => formWrap.classList.remove('is-highlighted'), 1600);
        }, 380);
      });
    });

    if (form && successBox) {
      ['input-name', 'input-city', 'input-contact', 'input-message', 'input-consent'].forEach((id) => {
        const field = document.getElementById(id);
        if (field) {
          field.addEventListener('input', updateFormProgress);
          field.addEventListener('change', updateFormProgress);
        }
      });
      updateFormProgress();

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const botcheckInput = document.getElementById('input-botcheck');
        if (botcheckInput && botcheckInput.checked) {
          return;
        }
        const now = Date.now();
        if (now - lastSubmittedAt < 15000) {
          return;
        }
        const t = translations[currentLang].participate;
        const name = document.getElementById('input-name').value.trim().slice(0, 120);
        const city = document.getElementById('input-city').value.trim().slice(0, 120);
        const contact = document.getElementById('input-contact').value.trim().slice(0, 160);
        const roleIdx = Number(roleInputEl?.value) || 0;
        const roleText = (t.roleCards?.[roleIdx]?.title || t.roles?.[roleIdx] || '').slice(0, 160);
        const message = document.getElementById('input-message').value.trim().slice(0, 2000);

        if (!name || !city || !contact || !message) {
          return;
        }

        const payload = {
          name,
          city,
          contact,
          role: roleText,
          message,
          language: currentLang
        };

        lastFormattedApplication = [
          `ARMAT — Заявка на вступление`,
          `Имя: ${name}`,
          `Город / страна: ${city}`,
          `Контакт: ${contact}`,
          `Участие: ${roleText}`,
          `О себе: ${message}`
        ].join('\n');

        const email = config.email || 'contact@armat.am';
        const subject = encodeURIComponent(`[ARMAT] Заявка на вступление — ${name}`);
        const body = encodeURIComponent(lastFormattedApplication);
        if (mailtoBtn) {
          mailtoBtn.href = `mailto:${email}?subject=${subject}&body=${body}`;
        }

        if (formError) formError.hidden = true;
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = t.submittingBtn;
        }

        let deliveredAutomatically = false;
        if (config.formEndpoint || config.web3formsKey) {
          try {
            deliveredAutomatically = await submitToConfiguredEndpoint(payload);
          } catch (_) {
            if (formError) {
              formError.textContent = t.errorText;
              formError.hidden = false;
            }
          }
        }

        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = t.submitBtn;
        }

        trackEvent(deliveredAutomatically ? 'application-sent' : 'application-fallback');

        if (deliveredAutomatically) {
          lastSubmittedAt = Date.now();
          if (successTitle) successTitle.textContent = t.sentTitle;
          if (successText) successText.textContent = t.sentText;
          if (previewBox) previewBox.hidden = true;
          if (fallbackActions) fallbackActions.hidden = true;
        } else {
          if (successTitle) successTitle.textContent = t.readyTitle;
          if (successText) successText.textContent = t.readyText;
          if (previewBox) {
            previewBox.textContent = lastFormattedApplication;
            previewBox.hidden = false;
          }
          if (fallbackActions) fallbackActions.hidden = false;
        }

        form.hidden = true;
        successBox.hidden = false;
      });

      if (copyAppBtn) {
        copyAppBtn.addEventListener('click', async () => {
          if (!lastFormattedApplication) return;
          await copyText(lastFormattedApplication);
          const t = translations[currentLang].participate;
          copyAppBtn.textContent = t.copiedAppBtn;
          setTimeout(() => {
            copyAppBtn.textContent = translations[currentLang].participate.copyAppBtn;
          }, 2000);
        });
      }

      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          form.reset();
          updateFormProgress();
          if (formError) formError.hidden = true;
          successBox.hidden = true;
          form.hidden = false;
        });
      }
    }

    const privacyDialog = document.getElementById('privacy-dialog');
    const privacyClose = document.getElementById('privacy-close-btn');
    if (privacyDialog) {
      document.querySelectorAll('.js-open-privacy').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (typeof privacyDialog.showModal === 'function') {
            privacyDialog.showModal();
          } else {
            privacyDialog.setAttribute('open', 'open');
          }
        });
      });
      if (privacyClose) {
        privacyClose.addEventListener('click', () => {
          if (typeof privacyDialog.close === 'function') {
            privacyDialog.close();
          } else {
            privacyDialog.removeAttribute('open');
          }
        });
      }
      privacyDialog.addEventListener('click', (e) => {
        if (e.target === privacyDialog && typeof privacyDialog.close === 'function') {
          privacyDialog.close();
        }
      });
    }

    document.querySelectorAll('.news-filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeNewsFilter = btn.getAttribute('data-filter') || 'all';
        showAllNews = false;
        document.querySelectorAll('.news-filter-btn').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        renderNews();
      });
    });

    const moreBtn = document.getElementById('news-more-btn');
    if (moreBtn) {
      moreBtn.addEventListener('click', () => {
        showAllNews = !showAllNews;
        renderNews();
      });
    }

    const revealEls = document.querySelectorAll('.reveal');
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.14 }
      );
      revealEls.forEach((el) => observer.observe(el));
    } else {
      revealEls.forEach((el) => el.classList.add('is-visible'));
    }
  }

  // Rotating hero headline: variants are stacked in one grid cell (see styles.css),
  // the first one stays the real H1 text for SEO and screen readers.
  function setupHeroTitleRotator() {
    const variants = Array.from(document.querySelectorAll('.hero-title-variant'));
    if (variants.length < 2) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let index = 0;
    window.setInterval(() => {
      if (document.hidden) return;
      const candidates = variants.filter((el) => el.textContent.trim() !== '');
      if (candidates.length < 2) return;
      variants[index].classList.remove('is-active');
      index = (index + 1) % variants.length;
      while (!candidates.includes(variants[index])) {
        index = (index + 1) % variants.length;
      }
      variants[index].classList.add('is-active');
    }, 5000);
  }

  applyConfig();
  const staticLang = (document.documentElement.lang || '').toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const urlLang = params.get('lang');
  if (urlLang && supportedLangs.includes(urlLang) && urlLang !== staticLang) {
    setLanguage(urlLang);
  }
  setupInteractions();
  setupHeroTitleRotator();

  document.addEventListener('click', (e) => {
    const link = e.target.closest && e.target.closest('a');
    if (!link) return;
    const href = link.getAttribute('href') || '';
    if (link.classList.contains('js-join-trigger')) trackEvent('cta-join');
    else if (/youtube\.com|youtu\.be/.test(href)) trackEvent('outbound-youtube');
    else if (/^https:\/\/t\.me\//.test(href)) trackEvent('outbound-telegram');
    else if (href.startsWith('mailto:')) trackEvent('outbound-email');
  });
  loadNewsFeed();
})();
