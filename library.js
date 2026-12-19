(() => {
  'use strict';
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

  const shelf = document.getElementById('shelf');
  const empty = document.getElementById('empty');
  let books = [], filter = 'all', query = '';

  const ext = f => f.split('.').pop().toLowerCase();

  async function coverFromPdf(url, host) {
    try {
      const pdf = await pdfjsLib.getDocument(url).promise;
      const page = await pdf.getPage(1);
      const vp = page.getViewport({ scale: 0.6 });
      const c = document.createElement('canvas');
      c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      host.replaceChildren(c);
    } catch (e) { /* keep placeholder */ }
  }

  function card(b, i) {
    const a = document.createElement('a');
    a.className = `book-card t-${b.type}`;
    a.href = `reader.html?id=${i}`;
    a.innerHTML = `<div class="cover"><div class="ph">${b.title}</div></div>
      <div class="meta"><b>${b.title}</b><small>${b.author || ''}</small><br>
      <span class="badge">${b.type} · ${ext(b.file)}</span></div>`;
    const cover = a.querySelector('.cover');
    if (b.cover) cover.innerHTML = `<img src="${b.cover}" alt="" style="width:100%;height:100%;object-fit:cover">`;
    else if (ext(b.file) === 'pdf') coverFromPdf(b.file, cover);
    return a;
  }

  function render() {
    shelf.replaceChildren();
    const q = query.toLowerCase();
    const list = books.map((b, i) => [b, i]).filter(([b]) =>
      (filter === 'all' || b.type === filter) &&
      (b.title + ' ' + (b.author || '')).toLowerCase().includes(q));
    list.forEach(([b, i]) => shelf.appendChild(card(b, i)));
    empty.hidden = list.length > 0;
  }

  document.getElementById('filters').addEventListener('click', e => {
    if (!e.target.dataset.f) return;
    filter = e.target.dataset.f;
    document.querySelectorAll('#filters button').forEach(b => b.classList.toggle('on', b === e.target));
    render();
  });
  document.getElementById('search').addEventListener('input', e => { query = e.target.value; render(); });

  fetch('lib/books.json').then(r => r.json()).then(d => { books = d; render(); })
    .catch(() => { empty.hidden = false; empty.textContent = 'Could not load lib/books.json. Run a local server (see README).'; });
})();
