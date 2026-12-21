(() => {
  'use strict';
  const WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER;

  const shelf = document.getElementById('shelf');
  const empty = document.getElementById('empty');
  let books = [], filter = 'all', query = '', sort = 'shelf';
  const readStats = () => {
    try { return JSON.parse(localStorage.getItem('fb:stats')) || {}; }
    catch { return {}; }
  };
  const ext = file => String(file || '').split('.').pop().toLowerCase();
  const safeText = value => String(value ?? '');
  const validBook = b => b && typeof b.title === 'string' &&
    typeof b.file === 'string' && ['pdf', 'epub'].includes(ext(b.file)) &&
    ['hardcover', 'softcover', 'magazine', 'newspaper', 'spiral'].includes(b.type || 'softcover');

  async function coverFromPdf(url, host) {
    try {
      const task = pdfjsLib.getDocument({ url, useWorkerFetch: true });
      const pdf = await task.promise;
      const page = await pdf.getPage(1);
      const viewport = page.getViewport({ scale: Math.min(0.7, 180 / page.getViewport({scale:1}).width) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext('2d', { alpha: false }), viewport }).promise;
      canvas.setAttribute('aria-hidden', 'true');
      host.replaceChildren(canvas);
      await pdf.destroy();
    } catch (error) {
      console.warn('Cover preview unavailable:', url, error);
    }
  }

  function card(book, index, stats) {
    const link = document.createElement('a');
    link.className = `book-card t-${book.type || 'softcover'}`;
    link.href = `reader.html?id=${index}`;
    link.setAttribute('aria-label', `Read ${book.title}`);
    const cover = document.createElement('div');
    cover.className = 'cover';
    const placeholder = document.createElement('div');
    placeholder.className = 'ph';
    placeholder.textContent = book.title;
    cover.append(placeholder);
    const meta = document.createElement('div');
    meta.className = 'meta';
    const title = document.createElement('b'); title.textContent = book.title;
    const author = document.createElement('small'); author.textContent = book.author || 'Unknown author';
    const type = document.createElement('span'); type.className = 'badge';
    type.textContent = `${book.type || 'softcover'} · ${ext(book.file).toUpperCase()}`;
    meta.append(title, author, document.createElement('br'), type);
    const stat = stats[index];
    if (stat?.opens) {
      const opens = document.createElement('span'); opens.className = 'badge';
      opens.textContent = `${stat.opens} opens`; meta.append(opens);
    }
    if (stat?.total > 0) {
      const progress = document.createElement('div'); progress.className = 'prog';
      const bar = document.createElement('i');
      bar.style.width = `${Math.max(0, Math.min(100, stat.page / stat.total * 100))}%`;
      progress.append(bar); meta.append(progress);
    }
    link.append(cover, meta);
    if (book.cover) {
      const img = document.createElement('img');
      img.src = book.cover; img.alt = `${book.title} cover`; img.loading = 'lazy';
      img.onerror = () => img.remove();
      cover.replaceChildren(img);
    } else if (ext(book.file) === 'pdf') {
      coverFromPdf(book.file, cover);
    }
    return link;
  }

  function render() {
    const stats = readStats();
    const q = query.trim().toLocaleLowerCase();
    const list = books.map((book, index) => ({ book, index })).filter(({book}) =>
      (filter === 'all' || (book.type || 'softcover') === filter) &&
      `${book.title} ${book.author || ''}`.toLocaleLowerCase().includes(q));
    if (sort === 'title') list.sort((a,b) => a.book.title.localeCompare(b.book.title));
    if (sort === 'recent') list.sort((a,b) => (stats[b.index]?.last || 0) - (stats[a.index]?.last || 0));
    if (sort === 'opens') list.sort((a,b) => (stats[b.index]?.opens || 0) - (stats[a.index]?.opens || 0));
    const fragment = document.createDocumentFragment();
    list.forEach(({book,index}) => fragment.append(card(book,index,stats)));
    shelf.replaceChildren(fragment);
    empty.hidden = list.length !== 0;
  }

  document.getElementById('filters').addEventListener('click', event => {
    const button = event.target.closest('button[data-f]');
    if (!button) return;
    filter = button.dataset.f;
    document.querySelectorAll('#filters button').forEach(b => b.classList.toggle('on', b === button));
    render();
  });
  document.getElementById('search').addEventListener('input', event => { query = event.target.value; render(); });
  document.getElementById('sort').addEventListener('change', event => { sort = event.target.value; render(); });

  async function loadLibrary() {
    if (location.protocol === 'file:') {
      throw new Error('This page was opened as a file. Start a local web server and open http://localhost:8000 instead.');
    }
    const url = new URL('lib/books.json', document.baseURI);
    const response = await fetch(url.href, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not fetch ${url.pathname} (HTTP ${response.status}).`);
    let data;
    try { data = await response.json(); }
    catch { throw new Error('lib/books.json is not valid JSON. Check commas, quotes and brackets.'); }
    if (!Array.isArray(data)) throw new Error('lib/books.json must contain a JSON array.');
    const rejected = data.filter(book => !validBook(book));
    books = data.filter(validBook);
    if (!books.length) {
      empty.hidden = false;
      empty.textContent = data.length
        ? `No valid books found (${rejected.length} invalid record(s)). Each book needs a title, a PDF/EPUB file path, and a supported type.`
        : 'Your library is empty. Add a PDF or EPUB record to lib/books.json.';
      return;
    }
    render();
  }

  loadLibrary().catch(error => {
    console.error('Flipbook library loading failed:', error);
    empty.hidden = false;
    empty.textContent = `Library loading failed: ${error.message || 'Unknown error.'}`;
  });
})();
