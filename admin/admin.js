(function () {
  const config = window.ARMAT_CONFIG || {};
  const translations = window.ARMAT_TRANSLATIONS || {};
  const repo = config.githubRepo || 'Messer1337/armat-site';
  const branch = config.githubBranch || 'main';
  const filePath = 'data/news.json';
  const tokenStorageKey = 'armat_gh_pat';

  let items = [];
  let selectedId = null;
  let editLang = 'ru';
  let searchQuery = '';
  let dirty = false;
  let ghToken = '';
  let ghFileSha = null;

  const el = {
    repoLabel: document.getElementById('repo-label'),
    repoCode: document.getElementById('gh-repo-code'),
    ghToggle: document.getElementById('gh-connect-toggle'),
    ghPanel: document.getElementById('gh-panel'),
    ghStatusText: document.getElementById('gh-status-text'),
    ghTokenForm: document.getElementById('gh-token-form'),
    ghTokenInput: document.getElementById('gh-token-input'),
    ghRemember: document.getElementById('gh-remember'),
    ghDisconnect: document.getElementById('gh-disconnect-btn'),
    publishBtn: document.getElementById('publish-btn'),
    newItemBtn: document.getElementById('new-item-btn'),
    searchInput: document.getElementById('search-input'),
    newsList: document.getElementById('news-list'),
    downloadBtn: document.getElementById('download-json-btn'),
    copyJsonBtn: document.getElementById('copy-json-btn'),
    editorEmpty: document.getElementById('editor-empty'),
    editorGrid: document.getElementById('editor-grid'),
    deleteBtn: document.getElementById('delete-item-btn'),
    fieldDate: document.getElementById('field-date'),
    fieldTag: document.getElementById('field-tag'),
    fieldPinned: document.getElementById('field-pinned'),
    fieldLink: document.getElementById('field-link'),
    fieldId: document.getElementById('field-id'),
    fieldTitle: document.getElementById('field-title'),
    fieldSummary: document.getElementById('field-summary'),
    langLabel1: document.getElementById('active-lang-label'),
    langLabel2: document.getElementById('active-lang-label-2'),
    previewCard: document.getElementById('preview-card'),
    dirtyBadge: document.getElementById('dirty-badge'),
    toast: document.getElementById('toast')
  };

  function showToast(message, isError = false) {
    el.toast.textContent = message;
    el.toast.classList.toggle('error', isError);
    el.toast.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.toast.hidden = true;
    }, 3600);
  }

  function encodeBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    return btoa(bin);
  }

  function decodeBase64Utf8(b64) {
    const clean = b64.replace(/\s+/g, '');
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  function setDirty(flag) {
    dirty = flag;
    el.dirtyBadge.hidden = !flag;
  }

  function sortItems() {
    items.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
  }

  function getSelectedItem() {
    return items.find((item) => item.id === selectedId) || null;
  }

  function updateConnectionUI(connected) {
    el.ghToggle.classList.toggle('connected', connected);
    el.ghStatusText.textContent = connected ? `GitHub: ${repo}` : 'GitHub не подключён';
    el.ghDisconnect.hidden = !connected;
  }

  function loadStoredToken() {
    try {
      return localStorage.getItem(tokenStorageKey) || sessionStorage.getItem(tokenStorageKey) || '';
    } catch (_) {
      return '';
    }
  }

  function saveStoredToken(token, remember) {
    try {
      localStorage.removeItem(tokenStorageKey);
      sessionStorage.removeItem(tokenStorageKey);
      if (token) {
        (remember ? localStorage : sessionStorage).setItem(tokenStorageKey, token);
      }
    } catch (_) {
      // Ignore storage errors
    }
  }

  async function loadNewsFromStatic() {
    try {
      const res = await fetch(`../${filePath}?v=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load news.json');
      const data = await res.json();
      if (Array.isArray(data)) {
        items = data;
        sortItems();
        selectedId = items[0]?.id || null;
      }
    } catch (_) {
      items = [];
    }
    renderAll();
  }

  async function loadNewsFromGitHub(token) {
    const res = await fetch(
      `https://api.github.com/repos/${repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json'
        }
      }
    );
    if (!res.ok) {
      throw new Error(`GitHub ${res.status}`);
    }
    const payload = await res.json();
    ghFileSha = payload.sha;
    const raw = decodeBase64Utf8(payload.content);
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      items = parsed;
      sortItems();
      selectedId = items[0]?.id || null;
      setDirty(false);
    }
  }

  async function publishToGitHub() {
    if (!ghToken) {
      el.ghPanel.hidden = false;
      showToast('Подключите GitHub Token для прямой публикации', true);
      return;
    }

    el.publishBtn.disabled = true;
    const prevLabel = el.publishBtn.textContent;
    el.publishBtn.textContent = 'Публикация...';

    try {
      if (!ghFileSha) {
        const checkRes = await fetch(
          `https://api.github.com/repos/${repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}`,
          {
            headers: {
              Authorization: `Bearer ${ghToken}`,
              Accept: 'application/vnd.github+json'
            }
          }
        );
        if (checkRes.ok) {
          const meta = await checkRes.json();
          ghFileSha = meta.sha;
        }
      }

      sortItems();
      const jsonContent = JSON.stringify(items, null, 2) + '\n';
      const putRes = await fetch(`https://api.github.com/repos/${repo}/contents/${filePath}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${ghToken}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: `Update news (${items.length} items) via Armat Admin`,
          content: encodeBase64Utf8(jsonContent),
          branch,
          ...(ghFileSha ? { sha: ghFileSha } : {})
        })
      });

      const result = await putRes.json();
      if (!putRes.ok) {
        throw new Error(result.message || `HTTP ${putRes.status}`);
      }
      ghFileSha = result.content?.sha || ghFileSha;
      setDirty(false);
      renderList();
      showToast('Опубликовано! GitHub Pages обновит сайт через ~1 минуту.');
    } catch (err) {
      showToast(`Ошибка публикации: ${err.message}`, true);
    } finally {
      el.publishBtn.disabled = false;
      el.publishBtn.textContent = prevLabel;
    }
  }

  function renderList() {
    const q = searchQuery.trim().toLowerCase();
    const visible = q
      ? items.filter((item) => {
          const text = [
            item.translations?.ru?.title,
            item.translations?.hy?.title,
            item.translations?.en?.title,
            item.id
          ]
            .join(' ')
            .toLowerCase();
          return text.includes(q);
        })
      : items;

    el.newsList.innerHTML = '';
    visible.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `news-list-item${item.id === selectedId ? ' active' : ''}`;

      const meta = document.createElement('div');
      meta.className = 'list-item-meta';
      const left = document.createElement('span');
      left.textContent = `${item.date || ''} · ${translations.ru?.news?.tags?.[item.tag] || item.tag}`;
      meta.appendChild(left);
      if (item.pinned) {
        const pin = document.createElement('span');
        pin.className = 'list-item-pin';
        pin.textContent = '★';
        meta.appendChild(pin);
      }

      const title = document.createElement('div');
      title.className = 'list-item-title';
      title.textContent =
        item.translations?.ru?.title || item.translations?.hy?.title || item.translations?.en?.title || '(Без заголовка)';

      btn.appendChild(meta);
      btn.appendChild(title);
      btn.addEventListener('click', () => {
        selectedId = item.id;
        renderAll();
      });

      el.newsList.appendChild(btn);
    });
  }

  function renderEditor() {
    const item = getSelectedItem();
    if (!item) {
      el.editorEmpty.hidden = false;
      el.editorGrid.hidden = true;
      return;
    }
    el.editorEmpty.hidden = true;
    el.editorGrid.hidden = false;

    el.fieldDate.value = item.date || '';
    el.fieldTag.value = item.tag || 'statement';
    el.fieldPinned.checked = Boolean(item.pinned);
    el.fieldLink.value = item.link || '';
    el.fieldId.value = item.id || '';

    const loc = item.translations?.[editLang] || { title: '', summary: '' };
    el.fieldTitle.value = loc.title || '';
    el.fieldSummary.value = loc.summary || '';

    const upper = editLang.toUpperCase();
    el.langLabel1.textContent = upper;
    el.langLabel2.textContent = upper;

    ['ru', 'hy', 'en'].forEach((code) => {
      const badge = document.getElementById(`badge-${code}`);
      const t = item.translations?.[code];
      if (badge) {
        badge.classList.toggle('filled', Boolean(t?.title?.trim() && t?.summary?.trim()));
      }
    });

    document.querySelectorAll('.lang-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.getAttribute('data-edit-lang') === editLang);
    });

    renderPreview(item);
  }

  function renderPreview(item) {
    const loc = item.translations?.[editLang] || {};
    const tNews = translations[editLang]?.news || translations.ru?.news || {};
    el.previewCard.className = `preview-news-card${item.pinned ? ' pinned' : ''}`;
    el.previewCard.innerHTML = '';

    const meta = document.createElement('div');
    meta.className = 'preview-meta';
    const tag = document.createElement('span');
    tag.className = 'preview-tag';
    tag.textContent = tNews.tags?.[item.tag] || item.tag || '';
    meta.appendChild(tag);

    if (item.pinned) {
      const pin = document.createElement('span');
      pin.style.color = '#c8553d';
      pin.style.fontWeight = '800';
      pin.textContent = `• ${tNews.pinnedBadge || 'Важное'}`;
      meta.appendChild(pin);
    }

    const date = document.createElement('span');
    date.className = 'preview-date';
    date.textContent = item.date || '';
    meta.appendChild(date);

    const h3 = document.createElement('h3');
    h3.textContent = loc.title || '(Заголовок не заполнен для этого языка)';

    const p = document.createElement('p');
    p.textContent = loc.summary || '(Краткий текст не заполнен для этого языка)';

    el.previewCard.appendChild(meta);
    el.previewCard.appendChild(h3);
    el.previewCard.appendChild(p);

    if (item.link) {
      const link = document.createElement('span');
      link.className = 'preview-link';
      link.textContent = `${tNews.readMore || 'Подробнее'} →`;
      el.previewCard.appendChild(link);
    }
  }

  function renderAll() {
    renderList();
    renderEditor();
  }

  function bindEvents() {
    el.ghToggle.addEventListener('click', () => {
      el.ghPanel.hidden = !el.ghPanel.hidden;
    });

    el.ghTokenForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const token = el.ghTokenInput.value.trim();
      if (!token) return;
      try {
        await loadNewsFromGitHub(token);
        ghToken = token;
        saveStoredToken(token, el.ghRemember.checked);
        updateConnectionUI(true);
        el.ghPanel.hidden = true;
        renderAll();
        showToast('GitHub подключён, новости синхронизированы');
      } catch (err) {
        showToast(`Не удалось подключиться: ${err.message}`, true);
      }
    });

    el.ghDisconnect.addEventListener('click', () => {
      ghToken = '';
      ghFileSha = null;
      saveStoredToken('', false);
      el.ghTokenInput.value = '';
      updateConnectionUI(false);
      showToast('Токен удалён из браузера');
    });

    el.publishBtn.addEventListener('click', publishToGitHub);

    el.newItemBtn.addEventListener('click', () => {
      const today = new Date().toISOString().slice(0, 10);
      const id = `${today}-post-${Date.now().toString().slice(-4)}`;
      const fresh = {
        id,
        date: today,
        tag: 'statement',
        pinned: false,
        link: '',
        translations: {
          ru: { title: '', summary: '' },
          hy: { title: '', summary: '' },
          en: { title: '', summary: '' }
        }
      };
      items.unshift(fresh);
      selectedId = id;
      setDirty(true);
      renderAll();
      el.fieldTitle.focus();
    });

    el.deleteBtn.addEventListener('click', () => {
      if (!selectedId) return;
      items = items.filter((item) => item.id !== selectedId);
      selectedId = items[0]?.id || null;
      setDirty(true);
      renderAll();
    });

    el.searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderList();
    });

    document.querySelectorAll('.lang-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        editLang = tab.getAttribute('data-edit-lang') || 'ru';
        renderEditor();
      });
    });

    function onFieldChange() {
      const item = getSelectedItem();
      if (!item) return;
      item.date = el.fieldDate.value;
      item.tag = el.fieldTag.value;
      item.pinned = el.fieldPinned.checked;
      item.link = el.fieldLink.value.trim();

      const newId = el.fieldId.value.trim().replace(/\s+/g, '-');
      if (newId && newId !== item.id) {
        item.id = newId;
        selectedId = newId;
      }

      if (!item.translations) item.translations = {};
      if (!item.translations[editLang]) item.translations[editLang] = {};
      item.translations[editLang].title = el.fieldTitle.value;
      item.translations[editLang].summary = el.fieldSummary.value;

      setDirty(true);
      renderList();
      renderPreview(item);

      const badge = document.getElementById(`badge-${editLang}`);
      if (badge) {
        badge.classList.toggle('filled', Boolean(el.fieldTitle.value.trim() && el.fieldSummary.value.trim()));
      }
    }

    [el.fieldDate, el.fieldTag, el.fieldPinned, el.fieldLink, el.fieldId, el.fieldTitle, el.fieldSummary].forEach(
      (input) => {
        input.addEventListener('input', onFieldChange);
        input.addEventListener('change', onFieldChange);
      }
    );

    el.downloadBtn.addEventListener('click', () => {
      sortItems();
      const blob = new Blob([JSON.stringify(items, null, 2) + '\n'], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'news.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Файл news.json скачан');
    });

    el.copyJsonBtn.addEventListener('click', async () => {
      sortItems();
      const text = JSON.stringify(items, null, 2) + '\n';
      try {
        await navigator.clipboard.writeText(text);
        showToast('JSON скопирован в буфер обмена');
      } catch (_) {
        showToast('Не удалось скопировать в буфер', true);
      }
    });
  }

  async function init() {
    if (el.repoLabel) el.repoLabel.textContent = repo;
    if (el.repoCode) el.repoCode.textContent = repo;

    bindEvents();

    const stored = loadStoredToken();
    if (stored) {
      ghToken = stored;
      el.ghTokenInput.value = stored;
      try {
        await loadNewsFromGitHub(stored);
        updateConnectionUI(true);
        renderAll();
        return;
      } catch (_) {
        updateConnectionUI(false);
      }
    }

    await loadNewsFromStatic();
  }

  init();
})();
