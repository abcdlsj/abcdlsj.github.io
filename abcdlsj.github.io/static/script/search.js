let searchIndex = null;
const searchCache = new Map();

async function loadSearchIndex() {
  if (searchIndex !== null) return searchIndex;
  try {
    const response = await fetch('/search-index.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    searchIndex = await response.json();
  } catch (error) {
    console.error('Failed to load the search index:', error);
    searchIndex = { words: {}, posts: {} };
  }
  return searchIndex;
}

async function search(query) {
  await loadSearchIndex();
  const normalizedQuery = query.trim().toLowerCase();
  if (searchCache.has(normalizedQuery)) {
    return searchCache.get(normalizedQuery);
  }

  const words = normalizedQuery.split(/\s+/).filter(Boolean);
  const results = new Map();

  for (const word of words) {
    for (const postURL of searchIndex.words[word] || []) {
      results.set(postURL, (results.get(postURL) || 0) + 1);
    }
    for (const [postURL, post] of Object.entries(searchIndex.posts || {})) {
      if ((post.title || '').toLowerCase().includes(word)) {
        results.set(postURL, (results.get(postURL) || 0) + 2);
      }
    }
  }

  const sortedResults = Array.from(results.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([url]) => url);

  searchCache.set(normalizedQuery, sortedResults);
  return sortedResults;
}

function escapeHTML(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightText(text, query) {
  const safeText = escapeHTML(text);
  const words = query.trim().split(/\s+/).filter(Boolean).map(escapeRegExp);
  if (words.length === 0) return safeText;
  return safeText.replace(new RegExp(`(${words.join('|')})`, 'gi'), '<mark>$1</mark>');
}

function formatSearchDate(value) {
  return value ? escapeHTML(value.slice(0, 10)) : '';
}

const QUICK_LINKS = [
  { title: 'All Posts', sub: '/posts', href: '/posts' },
  { title: 'About', sub: '/about', href: '/about' },
  { title: 'Songjian Li', sub: 'songjian.li', href: 'https://songjian.li', external: true },
  { title: 'Apps', sub: 'apps.songjian.li', href: 'https://apps.songjian.li', external: true },
  { title: 'Games', sub: 'games.songjian.li', href: 'https://games.songjian.li', external: true },
  { title: 'Toggle Theme', sub: 'Light / Dark', action: 'theme' },
];

function initSearch() {
  const modal = document.getElementById('cmd-modal');
  const toggleBtn = document.getElementById('search-toggle');
  const input = document.getElementById('search-input');
  const resultsEl = document.getElementById('search-results');
  if (!modal || !toggleBtn || !input || !resultsEl) return;

  let searchTimeout = null;
  let isComposing = false;
  let requestID = 0;
  let activeIdx = 0;

  function renderQuickLinks() {
    resultsEl.innerHTML = QUICK_LINKS.map((item, idx) => {
      if (item.action === 'theme') {
        return `
          <li class="cmd-result-item">
            <button type="button" class="cmd-result-link ${idx === 0 ? 'is-active' : ''}" data-cmd-action="theme" data-idx="${idx}">
              <span class="cmd-result-title">${escapeHTML(item.title)}</span>
              <span class="cmd-result-meta">${escapeHTML(item.sub)}</span>
            </button>
          </li>
        `;
      }
      const attrs = item.external ? ' target="_blank" rel="noreferrer"' : '';
      return `
        <li class="cmd-result-item">
          <a href="${escapeHTML(item.href)}" class="cmd-result-link ${idx === 0 ? 'is-active' : ''}" data-idx="${idx}"${attrs}>
            <span class="cmd-result-title">${escapeHTML(item.title)}</span>
            <span class="cmd-result-meta">${escapeHTML(item.sub)}</span>
          </a>
        </li>
      `;
    }).join('');
    activeIdx = 0;
    bindResultHover();
  }

  function displayResults(results, query) {
    if (results.length === 0) {
      resultsEl.innerHTML = '<li class="cmd-empty">No matching posts.</li>';
      return;
    }

    resultsEl.innerHTML = results.slice(0, 10).map((url, idx) => {
      const post = searchIndex.posts?.[url] || {};
      const title = post.title || url;
      const date = formatSearchDate(post.date);
      return `
        <li class="cmd-result-item">
          <a href="/posts/${escapeHTML(url)}.html" class="cmd-result-link ${idx === 0 ? 'is-active' : ''}" data-idx="${idx}">
            <span class="cmd-result-title">${highlightText(title, query)}</span>
            ${date ? `<time class="cmd-result-meta">${date}</time>` : ''}
          </a>
        </li>
      `;
    }).join('');
    activeIdx = 0;
    bindResultHover();
  }

  function getItems() {
    return Array.from(resultsEl.querySelectorAll('.cmd-result-link'));
  }

  function setActive(nextIdx) {
    const items = getItems();
    if (!items.length) return;
    activeIdx = ((nextIdx % items.length) + items.length) % items.length;
    items.forEach((el, i) => el.classList.toggle('is-active', i === activeIdx));
    items[activeIdx]?.scrollIntoView({ block: 'nearest' });
  }

  function bindResultHover() {
    const items = getItems();
    items.forEach((el, i) => {
      el.addEventListener('mouseenter', () => setActive(i));
      if (el.dataset.cmdAction === 'theme') {
        el.addEventListener('click', () => {
          setOpen(false);
          if (typeof window.__sjToggleTheme === 'function') {
            window.__sjToggleTheme(document.getElementById('theme-toggle'));
          }
        });
      }
    });
  }

  function setOpen(open) {
    modal.classList.toggle('is-open', open);
    toggleBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      input.value = '';
      renderQuickLinks();
      loadSearchIndex();
      requestAnimationFrame(() => input.focus());
    }
  }

  async function performSearch() {
    const query = input.value.trim();
    const currentRequest = ++requestID;
    if (query.length < 1) {
      renderQuickLinks();
      return;
    }
    if (query.length < 2) {
      const q = query.toLowerCase();
      const matchedQuick = QUICK_LINKS.filter((item) =>
        `${item.title} ${item.sub}`.toLowerCase().includes(q)
      );
      if (matchedQuick.length) {
        resultsEl.innerHTML = matchedQuick.map((item, idx) => {
          if (item.action === 'theme') {
            return `<li class="cmd-result-item"><button type="button" class="cmd-result-link ${idx === 0 ? 'is-active' : ''}" data-cmd-action="theme" data-idx="${idx}"><span class="cmd-result-title">${escapeHTML(item.title)}</span><span class="cmd-result-meta">${escapeHTML(item.sub)}</span></button></li>`;
          }
          const attrs = item.external ? ' target="_blank" rel="noreferrer"' : '';
          return `<li class="cmd-result-item"><a href="${escapeHTML(item.href)}" class="cmd-result-link ${idx === 0 ? 'is-active' : ''}" data-idx="${idx}"${attrs}><span class="cmd-result-title">${escapeHTML(item.title)}</span><span class="cmd-result-meta">${escapeHTML(item.sub)}</span></a></li>`;
        }).join('');
        activeIdx = 0;
        bindResultHover();
      }
      return;
    }

    resultsEl.innerHTML = '<li class="cmd-empty">Searching...</li>';
    const results = await search(query);
    if (currentRequest === requestID) displayResults(results, query);
  }

  function scheduleSearch() {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(performSearch, 120);
  }

  toggleBtn.addEventListener('click', () => {
    setOpen(!modal.classList.contains('is-open'));
  });

  modal.addEventListener('click', (e) => {
    if (e.target === modal) setOpen(false);
  });

  input.addEventListener('input', () => {
    if (!isComposing) scheduleSearch();
  });
  input.addEventListener('compositionstart', () => {
    isComposing = true;
  });
  input.addEventListener('compositionend', () => {
    isComposing = false;
    scheduleSearch();
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      setOpen(!modal.classList.contains('is-open'));
      return;
    }

    const isOpen = modal.classList.contains('is-open');
    if (isOpen) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        toggleBtn.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActive(activeIdx + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActive(activeIdx - 1);
      } else if (e.key === 'Enter') {
        const items = getItems();
        if (items[activeIdx]) {
          e.preventDefault();
          items[activeIdx].click();
        }
      }
      return;
    }

    const target = e.target;
    const isTyping =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target.isContentEditable;
    if (e.key === '/' && !isTyping && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      setOpen(true);
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSearch);
} else {
  initSearch();
}
