// PDF reader: lazy pages, highlight + page notes, remembers the page, mark the unit done.
import { S, docById, commit, nodeOf, statusOf, setStatus, readOnly, undo } from '../store.js';
import { esc, modal, toast, now, uid, debounce, cleanHTML, textOf } from '../util.js';
import { icon } from '../icons.js';
import { openDoc, renderPage, renderTextLayer, latest } from '../pdf.js';

export const keep = true;
let cur = null;

export async function render(view, params, { setTitle }) {
  const [id, pageArg, verPath] = params;
  const doc = docById(id);
  if (!doc) { view.innerHTML = `<div class="empty"><h3>Document not found</h3><a class="btn" href="#library">Back to Library</a></div>`; return; }
  const node = doc.node ? nodeOf(doc.node) : null;
  setTitle(doc.title.length > 46 ? doc.title.slice(0, 44) + '…' : doc.title,
    `${node && !readOnly() ? `<button class="btn sm ${statusOf(doc.node).s >= 2 ? 'ok' : 'ghost'}" id="mdone">${icon('check')} ${statusOf(doc.node).s >= 2 ? 'Done' : 'Mark done'}</button>` : ''}
     ${doc.url ? `<a class="btn sm ghost icon" href="${esc(doc.url)}" target="_blank" rel="noopener" title="Open on icai.org">${icon('link')}</a>` : ''}`);
  document.querySelector('#mdone')?.addEventListener('click', () => {
    const done = statusOf(doc.node).s >= 2;
    setStatus([doc.node], done ? 1 : 2, done ? 'Not done' : 'Done: ' + node.title);
    toast(done ? 'Marked as studying' : 'Marked done ✓', { action: 'Undo', onAction: undo });
    const b = document.querySelector('#mdone'); b.className = 'btn sm ' + (done ? 'ghost' : 'ok'); b.innerHTML = `${icon('check')} ${done ? 'Mark done' : 'Done'}`;
  });
  const ver = verPath ? (doc.versions || []).find(v => v.path === verPath) : latest(doc);
  view.innerHTML = `<div class="loading"><span class="spin"></span>Opening ${esc(doc.title)}…</div>`;
  let pdf;
  try { pdf = await openDoc(doc, ver?.path); }
  catch (e) {
    view.innerHTML = `<div class="card center"><h3>${e.message === 'NOARCHIVE' ? 'No saved copy yet' : 'Could not open this file'}</h3>
      <p class="mut">${e.message === 'NOARCHIVE' ? 'The weekly ICAI check saves a private copy of each file. Until then, open it on icai.org (works on your phone) or upload it in Library → Add.' : esc(e.message)}</p>
      <div class="row">${doc.url ? `<a class="btn" href="${esc(doc.url)}" target="_blank" rel="noopener">Open on icai.org</a>` : ''}<a class="btn ghost" href="#library">Library</a></div></div>`;
    return;
  }
  const path = ver.path, isOld = ver !== latest(doc);
  cur = { doc, pdf, path, zoom: +(localStorage.getItem('cad.zoom') || 1) };
  view.innerHTML = `
  ${isOld ? `<div class="card" style="margin-bottom:10px;background:var(--hi);color:#141b33;border:0">You're reading an older version. <a href="#reader/${doc.id}" style="color:inherit;font-weight:700">Open the latest</a></div>` : ''}
  <div class="reader">
    <div>
      <div class="rtools noprint" style="margin-bottom:10px">
        <button class="btn sm ghost icon" id="pp" aria-label="Previous page">‹</button>
        <input id="pg" inputmode="numeric" aria-label="Page"> <span class="small mut">of ${pdf.numPages}</span>
        <button class="btn sm ghost icon" id="np" aria-label="Next page">›</button>
        <span style="flex:1"></span>
        <button class="btn sm ghost icon" id="zo" aria-label="Zoom out">−</button>
        <span class="small num" id="zl">${Math.round(cur.zoom * 100)}%</span>
        <button class="btn sm ghost icon" id="zi" aria-label="Zoom in">+</button>
      </div>
      <div class="pages" id="pages"></div>
    </div>
    <aside class="rside noprint" id="rside"></aside>
  </div>`;
  const pagesEl = view.querySelector('#pages');
  const first = await pdf.getPage(1);
  const ratio = first.getViewport({ scale: 1 }).height / first.getViewport({ scale: 1 }).width;
  const width = () => Math.min(pagesEl.clientWidth - 28, 900) * cur.zoom;
  const rendered = new Map();
  const build = () => {
    pagesEl.innerHTML = '';
    rendered.clear();
    for (let i = 1; i <= pdf.numPages; i++) {
      const d = document.createElement('div');
      d.className = 'pg'; d.dataset.p = i;
      d.style.width = width() + 'px'; d.style.height = width() * ratio + 'px';
      pagesEl.append(d);
    }
    pagesEl.querySelectorAll('.pg').forEach(p => io.observe(p));
  };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) draw(+e.target.dataset.p); }), { rootMargin: '600px 0px' });
  async function draw(n) {
    if (rendered.has(n)) return; rendered.set(n, true);
    const host = pagesEl.querySelector(`.pg[data-p="${n}"]`); if (!host) return;
    const c = document.createElement('canvas');
    const { page, scale } = await renderPage(pdf, n, c, width());
    host.style.height = c.style.height; host.innerHTML = '';
    host.append(c);
    const tl = document.createElement('div'); tl.className = 'textLayer'; host.append(tl);
    renderTextLayer(page, tl, scale).catch(() => { });
    host.insertAdjacentHTML('beforeend', `<span class="num">${n}</span>`);
    paintHL(n);
  }
  function paintHL(n) {
    const host = pagesEl.querySelector(`.pg[data-p="${n}"]`); if (!host) return;
    host.querySelectorAll('.hlbox').forEach(x => x.remove());
    for (const [hid, h] of Object.entries(S.state.hl)) {
      if (h.del || h.doc !== doc.id || h.path !== path || h.page !== n) continue;
      for (const [x, y, w, hh] of h.rects) {
        const b = document.createElement('div'); b.className = 'hlbox ' + (h.color || ''); b.dataset.h = hid;
        Object.assign(b.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: hh * 100 + '%' });
        host.append(b);
      }
    }
  }
  build();
  // page tracking
  const pgIn = view.querySelector('#pg');
  const currentPage = () => {
    const mid = window.innerHeight / 2; let best = 1;
    for (const p of pagesEl.children) { const r = p.getBoundingClientRect(); if (r.top < mid) best = +p.dataset.p; else break; }
    return best;
  };
  const savePos = debounce(n => { if (!readOnly()) commit(st => { st.read.last = { doc: doc.id, page: n, t: now() }; st.read.docs[doc.id] = { page: n, t: now() }; }, { silent: true }); }, 1500);
  const onScroll = () => { const n = currentPage(); if (document.activeElement !== pgIn) pgIn.value = n; savePos(n); };
  window.addEventListener('scroll', onScroll, { passive: true });
  const goto = n => { n = Math.max(1, Math.min(pdf.numPages, n)); pagesEl.querySelector(`.pg[data-p="${n}"]`)?.scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); };
  pgIn.onchange = () => goto(+pgIn.value);
  view.querySelector('#pp').onclick = () => goto(currentPage() - 1);
  view.querySelector('#np').onclick = () => goto(currentPage() + 1);
  const rezoom = z => { cur.zoom = Math.max(0.5, Math.min(2.5, z)); localStorage.setItem('cad.zoom', cur.zoom); view.querySelector('#zl').textContent = Math.round(cur.zoom * 100) + '%'; const n = currentPage(); build(); goto(n); };
  view.querySelector('#zo').onclick = () => rezoom(cur.zoom - 0.15);
  view.querySelector('#zi').onclick = () => rezoom(cur.zoom + 0.15);
  const startPage = +pageArg || S.state.read.docs[doc.id]?.page || 1;
  setTimeout(() => goto(startPage), 50);
  pgIn.value = startPage;

  // highlight on selection
  let pop = null;
  const closePop = () => { pop?.remove(); pop = null; };
  const onSel = () => setTimeout(() => {
    if (readOnly()) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString().trim()) return;
    const range = sel.getRangeAt(0);
    const host = range.commonAncestorContainer.parentElement?.closest('.pg') || (range.commonAncestorContainer.closest?.('.pg'));
    if (!host || !pagesEl.contains(host)) return;
    const hb = host.getBoundingClientRect();
    const rects = [...range.getClientRects()].filter(r => r.width > 1 && r.height > 1)
      .map(r => [(r.left - hb.left) / hb.width, (r.top - hb.top) / hb.height, r.width / hb.width, r.height / hb.height]);
    if (!rects.length) return;
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    const last = range.getBoundingClientRect();
    closePop();
    pop = document.createElement('div'); pop.className = 'selpop';
    pop.innerHTML = `<button data-c="">🟨 Highlight</button><button data-c="green">🟩</button><button data-c="pink">🟥</button><button data-n>✎ Note</button>`;
    pop.style.left = Math.max(8, Math.min(window.innerWidth - 300, last.left)) + 'px';
    pop.style.top = Math.max(8, last.top - 50) + 'px';
    document.body.append(pop);
    const save = (color, note) => {
      const hid = uid('h');
      commit(st => { st.hl[hid] = { doc: doc.id, path, page: +host.dataset.p, rects, text, color, node: doc.node || null, note: note || '', t: now() }; }, { silent: true });
      sel.removeAllRanges(); closePop(); paintHL(+host.dataset.p); side();
    };
    pop.querySelectorAll('[data-c]').forEach(b => b.onmousedown = b.ontouchstart = e => { e.preventDefault(); save(b.dataset.c); });
    pop.querySelector('[data-n]').onmousedown = pop.querySelector('[data-n]').ontouchstart = e => {
      e.preventDefault(); closePop();
      const m = modal(`<h3>Note on highlight</h3><blockquote class="small mut">${esc(text.slice(0, 300))}</blockquote><textarea id="hn" placeholder="Your note"></textarea>
        <div class="row-end"><button class="btn ghost" data-close>Cancel</button><button class="btn" id="hs">Save</button></div>`);
      m.el.querySelector('#hs').onclick = () => { save('', m.el.querySelector('#hn').value); m.close(); };
    };
  }, 10);
  pagesEl.addEventListener('mouseup', onSel);
  pagesEl.addEventListener('touchend', onSel);
  const onDown = e => { if (pop && !pop.contains(e.target)) closePop(); };
  document.addEventListener('mousedown', onDown);

  // side panel: highlights + page notes for this doc
  function side() {
    const el = view.querySelector('#rside'); if (!el) return;
    const hls = Object.entries(S.state.hl).filter(([, h]) => !h.del && h.doc === doc.id).sort((a, b) => a[1].page - b[1].page);
    const older = hls.filter(([, h]) => h.path !== path).length;
    const pns = Object.entries(S.state.notes).filter(([, n]) => !n.del && n.doc === doc.id).sort((a, b) => (a[1].page || 0) - (b[1].page || 0));
    el.innerHTML = `
      <div class="card"><div class="spread"><b>Page notes</b>${readOnly() ? '' : `<button class="btn sm soft" id="pn">${icon('plus')} Note on this page</button>`}</div>
        ${pns.length ? pns.map(([nid, n]) => `<div class="note small" style="margin-top:8px"><a href="#" data-goto="${n.page}" class="tiny">Page ${n.page}</a><div>${n.html}</div>${readOnly() ? '' : `<button class="btn sm ghost" data-deln="${nid}" style="margin-top:6px">Delete</button>`}</div>`).join('') : '<p class="small mut">Add short notes in your own words while you read.</p>'}</div>
      <div class="card"><b>Highlights</b>${older ? `<p class="tiny mut">${older} highlight(s) are on an older version.</p>` : ''}
        ${hls.filter(([, h]) => h.path === path).map(([hid, h]) => `<div class="li" style="padding:8px 0"><div class="grow small"><a href="#" data-goto="${h.page}" class="tiny">p.${h.page}</a> ${esc(h.text.slice(0, 140))}${h.note ? `<div class="tiny mut">✎ ${esc(h.note)}</div>` : ''}</div>${readOnly() ? '' : `<button class="btn sm ghost icon" data-delh="${hid}" aria-label="Remove highlight">${icon('x')}</button>`}</div>`).join('') || '<p class="small mut">Select text on a page to highlight it.</p>'}
      </div>`;
    el.querySelectorAll('[data-goto]').forEach(a => a.onclick = e => { e.preventDefault(); goto(+a.dataset.goto); });
    el.querySelectorAll('[data-delh]').forEach(b => b.onclick = () => { const h = S.state.hl[b.dataset.delh]; commit(st => { st.hl[b.dataset.delh] = { ...h, del: true, t: now() }; }, { silent: true }); paintHL(h.page); side(); });
    el.querySelectorAll('[data-deln]').forEach(b => b.onclick = () => { commit(st => { st.notes[b.dataset.deln] = { ...st.notes[b.dataset.deln], del: true, t: now() }; }, { silent: true }); side(); });
    el.querySelector('#pn')?.addEventListener('click', () => {
      const pg = currentPage();
      const m = modal(`<h3>Note on page ${pg}</h3><textarea id="nt" placeholder="Your words: summary, memory trick, doubt…"></textarea>
        <div class="row-end"><button class="btn ghost" data-close>Cancel</button><button class="btn" id="ns">Save</button></div>`);
      m.el.querySelector('#ns').onclick = () => {
        const v = m.el.querySelector('#nt').value.trim(); if (!v) return m.close();
        commit(st => { st.notes[uid('n')] = { doc: doc.id, page: pg, node: doc.node || null, html: cleanHTML(esc(v).replace(/\n/g, '<br>')), t: now() }; }, { silent: true });
        m.close(); side();
      };
    });
  }
  side();
  return () => { window.removeEventListener('scroll', onScroll); document.removeEventListener('mousedown', onDown); io.disconnect(); closePop(); };
}
