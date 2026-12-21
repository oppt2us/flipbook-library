/* Extras: share/embed, print range, single/double view, link hotspots, backgrounds, stats, config */
(() => {
  'use strict';
  const C = window.FB_CONFIG || {};
  const start = () => {
    const F = window.FB, $ = F.$;
    const tools = document.querySelector('.tools');
    const add = (id, label, fn, before) => {
      const b = document.createElement('button'); b.id = id; b.textContent = label; b.onclick = fn;
      before ? tools.insertBefore(b, $(before)) : tools.append(b); return b;
    };
    const replace = (id, fn) => { const o = $(id), n = o.cloneNode(true); o.replaceWith(n); n.onclick = fn; };

    /* embed mode: ?embed=1 hides the header */
    if (new URLSearchParams(location.search).get('embed')) document.body.classList.add('embed');

    /* config: translated labels and hidden buttons */
    Object.entries(C.text || {}).forEach(([id, t]) => $(id) && ($(id).textContent = t));
    (C.hide || []).forEach(id => $(id)?.remove());

    /* single / double page view */
    add('view', F.store.get('single', false) ? 'Double page' : 'Single page', () => {
      F.store.set('single', !F.store.get('single', false)); location.reload();
    }, 'theme');

    /* backgrounds */
    let bg = F.store.get('bg', 0);
    const applyBg = () => { if (!document.body.classList.contains('light')) document.body.style.background = C.backgrounds[bg % C.backgrounds.length]; };
    add('bgbtn', 'Background', () => { bg++; F.store.set('bg', bg); document.body.style.background = ''; applyBg(); }, 'theme');
    applyBg();

    /* share dialog with link, iframe embed code and social links */
    const dlg = document.createElement('dialog');
    dlg.innerHTML = `<form method="dialog"><h3>Share</h3>
      <label>Link<input id="sLink" readonly></label>
      <label>Embed code<textarea id="sEmbed" rows="3" readonly></textarea></label>
      <div class="row"><button type="button" id="cLink">Copy link</button><button type="button" id="cEmb">Copy embed</button>
      <span id="soc"></span><button value="x">Close</button></div></form>`;
    document.body.append(dlg);
    replace('share', () => {
      const base = `${location.origin}${location.pathname}?id=${F.id}`, url = `${base}#page=${F.cur()}`, t = encodeURIComponent(F.book().title), u = encodeURIComponent(url);
      $('sLink').value = url;
      $('sEmbed').value = `<iframe src="${base}&embed=1" width="100%" height="600" style="border:0" allowfullscreen></iframe>`;
      $('soc').innerHTML = C.social === false ? '' :
        `<a target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${u}">Facebook</a>
         <a target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?url=${u}&text=${t}">X</a>
         <a target="_blank" rel="noopener" href="https://wa.me/?text=${t}%20${u}">WhatsApp</a>
         <a href="mailto:?subject=${t}&body=${u}">Email</a>`;
      dlg.showModal();
    });
    $('cLink').onclick = () => navigator.clipboard.writeText($('sLink').value).then(() => F.toast('Link copied'));
    $('cEmb').onclick = () => navigator.clipboard.writeText($('sEmbed').value).then(() => F.toast('Embed code copied'));

    /* print a page range (e.g. 1-3,7) */
    replace('print', async () => {
      const pdf = F.pdf(); if (!pdf) return window.open(F.book().file, '_blank');
      const r = prompt(`Pages to print (1-${F.total()}), e.g. 1-3,7`, `${F.cur()}`); if (!r) return;
      const pages = [...new Set(r.split(',').flatMap(p => { const [a, b = a] = p.split('-').map(Number); return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i); }))].filter(n => n >= 1 && n <= F.total());
      const w = window.open('', '_blank'); if (!w) return F.toast('Allow pop-ups to print');
      w.document.write('<title>Print</title><style>img{width:100%;page-break-after:always}body{margin:0}</style>');
      for (const n of pages) {
        const pg = await pdf.getPage(n), vp = pg.getViewport({ scale: 2 }), c = document.createElement('canvas');
        c.width = vp.width; c.height = vp.height;
        await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        w.document.write(`<img src="${c.toDataURL('image/jpeg', .9)}">`);
      }
      w.document.close(); setTimeout(() => w.print(), 400);
    });

    /* clickable links inside PDF pages */
    document.addEventListener('fb:page', async e => {
      const { n, page, host, vp } = e.detail;
      try {
        for (const a of await page.getAnnotations()) {
          if (a.subtype !== 'Link' || !(a.url || a.dest)) continue;
          const [x1, y1, x2, y2] = vp.convertToViewportRectangle(a.rect);
          const el = document.createElement('a');
          Object.assign(el.style, { position: 'absolute', zIndex: 3, cursor: 'pointer',
            left: Math.min(x1, x2) / vp.width * 100 + '%', top: Math.min(y1, y2) / vp.height * 100 + '%',
            width: Math.abs(x2 - x1) / vp.width * 100 + '%', height: Math.abs(y2 - y1) / vp.height * 100 + '%' });
          if (a.url) { el.href = a.url; el.target = '_blank'; el.rel = 'noopener'; }
          else el.onclick = async ev => {
            ev.preventDefault(); ev.stopPropagation();
            const d = typeof a.dest === 'string' ? await F.pdf().getDestination(a.dest) : a.dest;
            if (d) F.go((await F.pdf().getPageIndex(d[0])) + 1);
          };
          el.addEventListener('mousedown', ev => ev.stopPropagation());
          host.append(el);
        }
      } catch {}
    });

    /* local reading stats (shown on the shelf) */
    const stats = F.store.get('fb:stats', {}), s = stats[F.id] || { opens: 0 };
    s.opens++; s.last = Date.now(); stats[F.id] = s; F.store.set('fb:stats', stats);
    document.addEventListener('visibilitychange', () => {
      const st = F.store.get('fb:stats', {}); st[F.id] = { ...(st[F.id] || {}), page: F.cur(), total: F.total() }; F.store.set('fb:stats', st);
    });
    addEventListener('pagehide', () => { const st = F.store.get('fb:stats', {}); st[F.id] = { ...(st[F.id] || {}), page: F.cur(), total: F.total() }; F.store.set('fb:stats', st); });
  };
  document.addEventListener('fb:ready', start, { once: true });
})();
