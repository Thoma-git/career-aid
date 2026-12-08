// career-aid high-fi mock-ups (D.7): shared shell.
// Draws the mock-up toolbar (theme, labels, width) and the app sidebar, and swaps labels between
// English and the working German labels (IA §2) so layouts can be checked with the longer strings.
// Usage: <body data-screen="Home · #4" data-active="home"> … <nav data-sidebar></nav> …
// URL: ?theme=dark&lang=de&width=narrow; ?shot shows the window alone (for the screenshots).

(() => {
  const icon = (name, cls = 'i') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  const NAV = [
    { group: null },
    { id: 'home', ic: 'house', en: 'Home', de: 'Start', href: 'home.html' },
    { id: 'inbox', ic: 'inbox', en: 'Inbox', de: 'Eingang', count: '3', countLabel: '3 new jobs' },
    { id: 'tracker', ic: 'square-kanban', en: 'Tracker', de: 'Bewerbungen', href: 'tracker-board.html' },
    { group: 'Material', de: 'Material' },
    { id: 'profile', ic: 'user-round', en: 'Profile', de: 'Profil', count: '1', countLabel: '1 unverified item' },
    { id: 'cvs', ic: 'file-text', en: 'CVs', de: 'Lebensläufe', href: 'variant-editor.html' },
    { id: 'letters', ic: 'pen-line', en: 'Letters', de: 'Briefe' },
    { id: 'documents', ic: 'folder', en: 'Documents', de: 'Dokumente' },
    { group: '' },
    { id: 'statistics', ic: 'chart-column', en: 'Statistics', de: 'Statistik' },
    { group: '' },
    { id: 'repair', ic: 'wrench', en: 'Repair Center', de: 'Reparatur-Center', count: '1', countLabel: '1 issue' },
    { id: 'settings', ic: 'settings', en: 'Settings', de: 'Einstellungen' },
  ];

  function sidebar(active) {
    const groups = [];
    let cur = null;
    for (const item of NAV) {
      if ('group' in item) groups.push((cur = { label: item.group, de: item.de, items: [] }));
      else cur.items.push(item);
    }
    const nav = groups.map((gr) => {
      const label = gr.label ? `<div class="nav-group" data-de="${gr.de}">${gr.label}</div>` : '';
      const items = gr.items.map((it) => {
        const current = it.id === active ? ' aria-current="page"' : '';
        const count = it.count ? `<span class="count" aria-label="${it.countLabel}">${it.count}</span>` : '';
        return `<a href="${it.href ?? '#'}"${current} title="${it.en}">${icon(it.ic)}<span class="lbl" data-de="${it.de}">${it.en}</span>${count}</a>`;
      }).join('');
      return `<div class="nav">${label}${items}</div>`;
    }).join('');
    return `
      <div class="brand"><span class="mark" aria-hidden="true">ca</span><span class="lbl">career-aid</span></div>
      <button type="button" class="switcher" aria-label="Workspace: Jane Doe, ~/Documents/career-aid. Change workspace">
        <span class="ws-stripe" aria-hidden="true"></span>
        <span class="ws-text"><b>Jane Doe</b><small>~/Documents/career-aid</small></span>
        ${icon('chevron-down', 'i chev')}
      </button>
      ${nav}
      <a class="ai-status" href="#" title="Settings → AI">
        <span class="badge feedback-local">${icon('laptop', 'i sm')}<span class="lbl" data-de="Nur lokal">Local only</span></span>
        <span class="lbl model">qwen3:8b · Ollama</span>
      </a>`;
  }

  function toolbar(screen) {
    const bar = document.createElement('div');
    bar.className = 'mk-bar';
    bar.innerHTML = `
      <a href="index.html">← All mock-ups</a>
      <span class="mk-title"></span>
      <span class="mk-spacer"></span>
      <span>Theme</span>
      <button type="button" data-theme-set="light">Light</button>
      <button type="button" data-theme-set="dark">Dark</button>
      <span>Labels</span>
      <button type="button" data-lang="en">EN</button>
      <button type="button" data-lang="de">DE</button>
      <span>Width</span>
      <button type="button" data-width="wide">1280</button>
      <button type="button" data-width="narrow">720</button>`;
    bar.querySelector('.mk-title').textContent = screen;
    document.body.prepend(bar);
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.themeSet) setTheme(b.dataset.themeSet);
      if (b.dataset.lang) setLang(b.dataset.lang);
      if (b.dataset.width) setWidth(b.dataset.width);
    });
  }

  const press = (attr, value) => {
    for (const b of document.querySelectorAll(`[${attr}]`)) b.setAttribute('aria-pressed', String(b.getAttribute(attr) === value));
  };

  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    press('data-theme-set', theme);
    localStorage.setItem('mk-theme', theme);
  }

  function setLang(lang) {
    for (const el of document.querySelectorAll('[data-de]')) {
      if (!('en' in el.dataset)) el.dataset.en = el.textContent;
      el.textContent = lang === 'de' ? el.dataset.de : el.dataset.en;
    }
    document.documentElement.lang = lang;
    press('data-lang', lang);
    localStorage.setItem('mk-lang', lang);
  }

  function setWidth(w) {
    for (const win of document.querySelectorAll('.window')) win.classList.toggle('narrow', w === 'narrow');
    press('data-width', w);
  }

  // Theme is set before first paint to avoid a light flash in dark mode.
  const params = new URLSearchParams(location.search);
  document.documentElement.dataset.theme = params.get('theme') ?? localStorage.getItem('mk-theme') ?? 'light';

  document.addEventListener('DOMContentLoaded', () => {
    const body = document.body;
    for (const nav of document.querySelectorAll('[data-sidebar]')) {
      nav.classList.add('sidebar');
      nav.setAttribute('aria-label', 'Main');
      nav.innerHTML = sidebar(body.dataset.active);
    }
    if (params.has('shot')) body.classList.add('shot');
    else if (body.dataset.screen) toolbar(body.dataset.screen);
    setTheme(document.documentElement.dataset.theme);
    setLang(params.get('lang') ?? localStorage.getItem('mk-lang') ?? 'en');
    setWidth(params.get('width') ?? 'wide');
  });
})();
