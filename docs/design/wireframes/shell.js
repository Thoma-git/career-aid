// career-aid low-fi wireframes (D.6): shared shell.
// Draws the wireframe toolbar and the app sidebar, and swaps labels between English and the
// working German labels (IA §2) so layouts can be checked with the longer strings (principle 7).
// Usage: <body data-screen="Inbox · #5" data-active="inbox"> … <nav data-sidebar></nav> …

(() => {
  const NAV = [
    { group: null },
    { id: 'home', ic: '⌂', en: 'Home', de: 'Start' },
    { id: 'inbox', ic: '✉', en: 'Inbox', de: 'Eingang', count: '3' },
    { id: 'tracker', ic: '▤', en: 'Tracker', de: 'Bewerbungen' },
    { group: 'Material', de: 'Material' },
    { id: 'profile', ic: '☺', en: 'Profile', de: 'Profil', count: '2' },
    { id: 'cvs', ic: '▧', en: 'CVs', de: 'Lebensläufe' },
    { id: 'letters', ic: '✎', en: 'Letters', de: 'Briefe' },
    { id: 'documents', ic: '▢', en: 'Documents', de: 'Dokumente' },
    { group: '' },
    { id: 'statistics', ic: '▥', en: 'Statistics', de: 'Statistik' },
    { group: '' },
    { id: 'repair', ic: '⚠', en: 'Repair Center', de: 'Reparatur-Center', count: '2' },
    { id: 'settings', ic: '⚙', en: 'Settings', de: 'Einstellungen' },
  ];

  const LINKS = {
    home: null, inbox: '05-inbox.html', tracker: '10-tracker-board.html', profile: '17-profile-editor.html',
    cvs: '20-cv-library.html', letters: null, documents: '25-documents.html', statistics: null,
    repair: '28-repair-center.html', settings: '29-settings-ai.html',
  };

  function sidebar(active) {
    const groups = [];
    let cur = null;
    for (const item of NAV) {
      if ('group' in item) {
        cur = { label: item.group, de: item.de, items: [] };
        groups.push(cur);
      } else cur.items.push(item);
    }
    const g = groups.map(gr => {
      const label = gr.label ? `<div class="nav-group-label" data-de="${gr.de}">${gr.label}</div>` : '';
      const items = gr.items.map(it => {
        const href = LINKS[it.id] ?? '#';
        const cur = it.id === active ? ' aria-current="page"' : '';
        const count = it.count ? `<span class="count" aria-label="${it.count} need action">${it.count}</span>` : '';
        return `<a href="${href}"${cur} title="${it.en}"><span class="ic" aria-hidden="true">${it.ic}</span><span class="lbl" data-de="${it.de}">${it.en}</span>${count}</a>`;
      }).join('');
      return `<div class="nav">${label}${items}</div>`;
    }).join('');
    return `
      <a class="switcher" href="#" aria-label="Workspace: Jane Doe, change workspace">
        <b><span class="full">Jane Doe</span><span class="initials" aria-hidden="true">JD</span> <span aria-hidden="true">⌄</span></b>
        <small>~/Documents/career-aid</small>
      </a>
      ${g}
      <div class="side-foot">
        <span><span class="badge outline" title="Local only">● <span class="long" data-de="Nur lokal">Local only</span></span></span>
        <span class="long">qwen3:8b · Ollama</span>
      </div>`;
  }

  function toolbar(screen) {
    const bar = document.createElement('div');
    bar.className = 'wf-bar';
    bar.innerHTML = `
      <a href="index.html">← All wireframes</a>
      <span class="wf-title"></span>
      <span class="wf-spacer"></span>
      <span>Labels</span>
      <button type="button" data-lang="en">EN</button>
      <button type="button" data-lang="de">DE</button>
      <span>Width</span>
      <button type="button" data-width="wide">1280</button>
      <button type="button" data-width="narrow">720 (half 14")</button>`;
    bar.querySelector('.wf-title').textContent = screen;
    document.body.prepend(bar);
    bar.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.lang) setLang(b.dataset.lang);
      if (b.dataset.width) setWidth(b.dataset.width);
    });
  }

  function setLang(lang) {
    for (const el of document.querySelectorAll('[data-de]')) {
      if (!('en' in el.dataset)) el.dataset.en = el.textContent;
      el.textContent = lang === 'de' ? el.dataset.de : el.dataset.en;
    }
    document.documentElement.lang = lang;
    for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
    localStorage.setItem('wf-lang', lang);
  }

  function setWidth(w) {
    for (const win of document.querySelectorAll('.window')) {
      win.classList.toggle('narrow', w === 'narrow');
      win.style.width = '';
    }
    for (const b of document.querySelectorAll('[data-width]')) b.setAttribute('aria-pressed', String(b.dataset.width === w));
  }

  document.addEventListener('DOMContentLoaded', () => {
    const body = document.body;
    for (const nav of document.querySelectorAll('[data-sidebar]')) {
      nav.classList.add('sidebar');
      nav.setAttribute('aria-label', 'Main');
      nav.innerHTML = sidebar(body.dataset.active);
    }
    if (body.dataset.screen) toolbar(body.dataset.screen);
    const params = new URLSearchParams(location.search);
    setLang(params.get('lang') ?? localStorage.getItem('wf-lang') ?? 'en');
    setWidth(params.get('width') ?? 'wide');
  });
})();
