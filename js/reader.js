(() => {
  'use strict';
  const WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER;

  const $ = id => document.getElementById(id);
  const bookEl = $('book'), plist = $('plist');
  const id = Number(new URLSearchParams(location.search).get('id'));
  const store = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };

  const TYPES = {
    hardcover: { cover: true,  hardEnds: true,  shadow: 0.7,  time: 1000, scale: 1.6 },
    softcover: { cover: true,  hardEnds: false, shadow: 0.5,  time: 750,  scale: 1.6 },
    magazine:  { cover: true,  hardEnds: false, shadow: 0.35, time: 600,  scale: 1.8 },
    newspaper: { cover: false, hardEnds: false, shadow: 0.25, time: 500,  scale: 2.0 },
    spiral:    { cover: false, hardEnds: false, shadow: 0.4,  time: 650,  scale: 1.7 }
  };

  let book, cfg, flip, pdf, rend, total = 0, cur = 1, zoom = 1, soundOn = true, timer = null;
  const rendered = new Map(), textCache = {};
  const audio = new Audio('assets/audio/flip.mp3'); audio.volume = .5;
  const key = k => `fb:${id}:${k}`;

  const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 1800); };
  const sound = () => { if (soundOn) { audio.currentTime = 0; audio.play().catch(() => {}); } };

  /* ---------- Navigation (works for PDF flip and EPUB) ---------- */
  const go = n => {
    if (!Number.isFinite(Number(n)) || total < 1) return;
    n = Math.max(1, Math.min(total, Math.round(Number(n))));
    if (rend) {
      const locations = rend.book.locations;
      if (locations?.length()) rend.display(locations.cfiFromPercentage((n - 1) / Math.max(1, total - 1)));
    } else if (flip) flip.turnToPage(n - 1);
  };
  const next = () => rend ? rend.next() : flip.flipNext();
  const prev = () => rend ? rend.prev() : flip.flipPrev();

  function setPage(n) {
    cur = n;
    $('range').value = $('pageNo').value = n;
    store.set(key('page'), n);
    history.replaceState(null, '', `#page=${n}`);
    document.querySelectorAll('.th').forEach(t => t.classList.toggle('on', Number(t.dataset.n) === n));
    if (!rend) {
      for (let i = Math.max(1, n - 2); i <= Math.min(total, n + 4); i++) renderPage(i);
    }
  }

  /* ---------- Open ---------- */
  async function init() {
    const response = await fetch('lib/books.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`Library data request failed (${response.status}).`);
    const books = await response.json();
    if (!Array.isArray(books)) throw new Error('lib/books.json must contain an array.');
    book = Number.isInteger(id) && id >= 0 ? books[id] : null;
    if (!book) return ($('status').textContent = 'Book not found.');
    $('title').textContent = document.title = book.title;
    cfg = TYPES[book.type] || TYPES.softcover;
    book.type = TYPES[book.type] ? book.type : 'softcover';
    bookEl.className = 'book ' + book.type;
    document.body.classList.toggle('light', store.get('light', false));
    try {
      String(book.file).toLowerCase().endsWith('.epub') ? openEpub() : await openPdf();
    } catch (e) {
      $('status').textContent = `Could not open this book: ${e.message || 'check the file path and format.'}`;
      console.error(e);
    }
  }

  async function openPdf() {
    pdf = await pdfjsLib.getDocument(book.file).promise;
    total = pdf.numPages;
    const vp = (await pdf.getPage(1)).getViewport({ scale: 1 });
    const ratio = vp.height / vp.width;
    const w = Math.min(560, Math.floor((innerHeight - 180) / ratio)), h = Math.round(w * ratio);
    const count = total + (cfg.hardEnds && total % 2 ? 1 : 0);
    if (store.get('single', false)) { bookEl.style.width = w + 'px'; bookEl.style.height = h + 'px'; }

    for (let i = 1; i <= count; i++) {
      const p = document.createElement('div');
      p.className = 'page ' + (i % 2 ? 'r' : 'l');
      p.dataset.n = i;
      if (cfg.hardEnds && (i === 1 || i === count)) { p.dataset.density = 'hard'; p.classList.add('hard'); }
      if (i > total) p.classList.add('blank');
      bookEl.appendChild(p);
    }
    flip = new St.PageFlip(bookEl, {
      width: w, height: h, size: 'fixed', showCover: cfg.cover, maxShadowOpacity: cfg.shadow,
      flippingTime: cfg.time, drawShadow: true, mobileScrollSupport: false, usePortrait: true
    });
    flip.loadFromHTML(bookEl.querySelectorAll('.page'));
    flip.on('flip', e => { setPage(e.data + 1); sound(); });
    ready();
    const start = Number(location.hash.match(/page=(\d+)/)?.[1]) || store.get(key('page'), 1);
    if (start > 1) go(start); else setPage(1);
    loadOutline();
  }

  async function renderPage(n) {
    if (n < 1 || n > total || !pdf) return;
    const host = bookEl.querySelector(`.page[data-n="${n}"]`);
    if (!host) return;
    if (rendered.has(n)) return rendered.get(n);
    const task = (async () => {
      const page = await pdf.getPage(n);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vp = page.getViewport({ scale: cfg.scale * dpr / 1.5 });
      const c = document.createElement('canvas');
      c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      await page.render({ canvasContext: c.getContext('2d', { alpha: false }), viewport: vp }).promise;
      if (!host.isConnected && !bookEl.contains(host)) return;
      host.replaceChildren(c);
      document.dispatchEvent(new CustomEvent('fb:page', { detail: { n, page, host, vp: page.getViewport({ scale: 1 }) } }));
    })().catch(error => {
      rendered.delete(n);
      console.error(`Could not render page ${n}:`, error);
    });
    rendered.set(n, task);
    return task;
  }

  function openEpub() {
    bookEl.hidden = true; $('epub').hidden = false;
    const eb = ePub(book.file);
    rend = eb.renderTo('epub', { width: '100%', height: '100%', flow: 'paginated', spread: 'auto' });
    rend.display();
    eb.ready.then(() => eb.locations.generate(1200)).then(() => {
      total = eb.locations.length(); ready();
    });
    rend.on('relocated', l => { if (total) setPage(Math.max(1, Math.round(eb.locations.percentageFromCfi(l.start.cfi) * total))); });
    eb.loaded.navigation.then(nav => { rend.toc = nav.toc; });
  }

  function ready() {
    $('status').hidden = true;
    $('range').max = $('pageNo').max = total;
    $('total').textContent = total;
    document.dispatchEvent(new Event('fb:ready'));
  }

  /* ---------- Panels ---------- */
  const panels = {
    thumbs: { title: 'Pages', grid: true, fill: fillThumbs },
    toc:    { title: 'Contents', fill: fillToc },
    search: { title: 'Search', search: true, fill: () => (plist.innerHTML = '<small>Type a word and press Find.</small>') },
    marks:  { title: 'Bookmarks', fill: fillMarks }
  };
  let openPanel = null;

  function showPanel(name) {
    const p = panels[name];
    if (openPanel === name) return closePanel();
    openPanel = name;
    $('panel').hidden = false; $('ptitle').textContent = p.title;
    $('sform').hidden = !p.search; plist.className = p.grid ? 'grid' : '';
    plist.innerHTML = ''; p.fill();
  }
  function closePanel() { openPanel = null; $('panel').hidden = true; }

  async function fillThumbs() {
    if (!pdf) return (plist.innerHTML = '<small>Thumbnails are available for PDFs.</small>');
    for (let n = 1; n <= total && openPanel === 'thumbs'; n++) {
      const b = document.createElement('button');
      b.className = 'th'; b.dataset.n = n; b.innerHTML = `<span>${n}</span>`;
      b.onclick = () => go(n);
      plist.prepend(b); plist.append(b);
      const pg = await pdf.getPage(n), vp = pg.getViewport({ scale: .25 });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      b.prepend(c);
      if (n === cur) b.classList.add('on');
    }
  }

  let outline = [];
  async function loadOutline() {
    const raw = await pdf.getOutline();
    const walk = async (items, depth) => {
      for (const it of items || []) {
        try {
          let dest = typeof it.dest === 'string' ? await pdf.getDestination(it.dest) : it.dest;
          const page = dest ? (await pdf.getPageIndex(dest[0])) + 1 : null;
          if (page) outline.push({ title: it.title, page, depth });
        } catch {}
        await walk(it.items, depth + 1);
      }
    };
    await walk(raw, 0);
  }
  function fillToc() {
    if (rend) {
      (rend.toc || []).forEach(t => addItem(t.label.trim(), () => rend.display(t.href)));
    } else outline.forEach(o => addItem(o.title, () => go(o.page), o.depth, o.page));
    if (!plist.children.length) plist.innerHTML = '<small>This book has no table of contents.</small>';
  }
  function addItem(label, fn, depth = 0, page) {
    const b = document.createElement('button');
    b.className = 'item'; b.style.paddingLeft = `${.6 + depth}rem`;
    b.textContent = label;
    if (page) { const small = document.createElement('small'); small.textContent = ` p.${page}`; b.append(small); }
    b.onclick = fn; plist.append(b);
  }

  function fillMarks() {
    const marks = store.get(key('marks'), []);
    if (!marks.length) plist.innerHTML = '<small>No bookmarks yet. Use Bookmark on any page.</small>';
    [...marks].sort((a, b) => a - b).forEach(n => addItem(`Page ${n}`, () => go(n)));
  }
  $('mark').onclick = () => {
    let m = store.get(key('marks'), []);
    const has = m.includes(cur);
    m = has ? m.filter(x => x !== cur) : [...m, cur];
    store.set(key('marks'), m);
    toast(has ? `Removed bookmark on page ${cur}` : `Bookmarked page ${cur}`);
    if (openPanel === 'marks') { plist.innerHTML = ''; fillMarks(); }
  };

  /* ---------- Search (PDF text) ---------- */
  $('sform').onsubmit = async e => {
    e.preventDefault();
    const q = $('q').value.trim().toLowerCase();
    if (!q || !pdf) return;
    plist.innerHTML = '<small>Searching…</small>';
    const hits = [];
    for (let n = 1; n <= total; n++) {
      if (!(n in textCache)) textCache[n] = (await (await pdf.getPage(n)).getTextContent()).items.map(i => i.str).join(' ');
      const t = textCache[n], at = t.toLowerCase().indexOf(q);
      if (at > -1) hits.push({ n, snip: t.slice(Math.max(0, at - 30), at + q.length + 50), at: Math.min(30, at), len: q.length });
    }
    plist.innerHTML = hits.length ? '' : '<small>No matches found.</small>';
    hits.forEach(h => {
      const b = document.createElement('button'); b.className = 'item';
      const s = h.snip, i = h.at;
      b.innerHTML = `<small>Page ${h.n}</small><br>…${esc(s.slice(0, i))}<mark>${esc(s.slice(i, i + h.len))}</mark>${esc(s.slice(i + h.len))}…`;
      b.onclick = () => go(h.n); plist.append(b);
    });
  };
  const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  /* ---------- Toolbar ---------- */
  document.querySelectorAll('[data-panel]').forEach(b => b.onclick = () => showPanel(b.dataset.panel));
  $('pclose').onclick = closePanel;
  $('first').onclick = () => go(1); $('last').onclick = () => go(total);
  $('prev').onclick = prev; $('next').onclick = next;
  $('range').oninput = e => go(+e.target.value);
  $('pageNo').onchange = e => { const n = Number(e.target.value); if (Number.isFinite(n)) go(n); else e.target.value = cur; };
  $('zoomIn').onclick = () => zoomTo(zoom + .15);
  $('zoomOut').onclick = () => zoomTo(zoom - .15);
  const zoomTo = z => { zoom = Math.max(.5, Math.min(2.2, z)); bookEl.style.transform = `scale(${zoom})`; };
  $('stage').addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); zoomTo(zoom - e.deltaY * .002); } }, { passive: false });
  $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  $('theme').onclick = () => { const l = document.body.classList.toggle('light'); store.set('light', l); };
  $('sound').onclick = e => { soundOn = !soundOn; e.target.textContent = soundOn ? 'Sound on' : 'Sound off'; e.target.setAttribute('aria-pressed', soundOn); };
  $('dl').onclick = () => { const a = document.createElement('a'); a.href = book.file; a.download = ''; a.click(); };
  $('print').onclick = () => window.open(book.file, '_blank');
  $('share').onclick = async () => {
    const url = `${location.origin}${location.pathname}?id=${id}#page=${cur}`;
    try { navigator.share ? await navigator.share({ title: book.title, url }) : await navigator.clipboard.writeText(url); toast('Link ready to share'); }
    catch { toast('Could not share'); }
  };
  $('play').onclick = e => {
    if (timer) { clearInterval(timer); timer = null; e.target.textContent = 'Autoplay'; return; }
    e.target.textContent = 'Stop';
    timer = setInterval(() => cur >= total ? (clearInterval(timer), timer = null, e.target.textContent = 'Autoplay') : next(), (window.FB_CONFIG?.autoplayMs || 3500));
  };
  addEventListener('keydown', e => {
    if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight') next();
    if (e.key === 'ArrowLeft') prev();
    if (e.key === 'Home') go(1);
    if (e.key === 'End') go(total);
    if (e.key === '+' || e.key === '=') zoomTo(zoom + .15);
    if (e.key === '-') zoomTo(zoom - .15);
    if (e.key.toLowerCase() === 'f') $('full').click();
  });

  window.FB = { id, go, next, prev, toast, store, key, $, cur: () => cur, total: () => total, pdf: () => pdf, book: () => book };
  init();
})();
