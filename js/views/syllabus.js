// Syllabus tracker: tree with cascading ticks, one-click status, multi-select, swipe, board with drag and drop.
import { S, statusOf, setStatus, undo, nodeOf, leavesOf, progress, papersFor, readOnly, pathOf, questions, docById } from '../store.js';
import { esc, STATUS, STATUS_SHORT, toast, confirmBox, modal, textOf } from '../util.js';
import { icon } from '../icons.js';

const LS = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
let ui = { mode: LS.get('cad.sylmode') || 'list', open: new Set(LS.get('cad.open') || []), q: '', select: false, sel: new Set(), last: null };

export async function render(view, params, { setTitle }) {
  const pid = params[0] || 'all';
  setTitle('Syllabus', `<button class="btn sm ghost" id="undoBtn" title="Undo (Ctrl+Z)" ${S.undo.length ? '' : 'disabled'}>${icon('undo')} Undo</button>`);
  document.querySelector('#undoBtn').onclick = () => { const l = undo(); if (l) toast('Undone: ' + l); };
  const papers = papersFor();
  const shown = pid === 'all' ? papers : papers.filter(p => p.id === pid);
  if (pid !== 'all' && shown.length && !ui.open.has(pid)) ui.open.add(pid);
  view.innerHTML = `
    <div class="spread" style="margin-bottom:12px">
      <div class="chips">${[['all', 'All papers'], ...papers.map(p => [p.id, 'Paper ' + p.no])].map(([k, l]) => `<a class="chip ${pid === k ? 'on' : ''}" href="#syllabus/${k}">${l}</a>`).join('')}</div>
      <div class="row">
        <div class="seg" role="group" aria-label="View"><button data-m="list" class="${ui.mode === 'list' ? 'on' : ''}">List</button><button data-m="board" class="${ui.mode === 'board' ? 'on' : ''}">Board</button></div>
        ${ui.mode === 'list' && !readOnly() ? `<button class="btn sm ${ui.select ? '' : 'ghost'}" id="selBtn">${ui.select ? 'Done selecting' : 'Select'}</button>` : ''}
      </div>
    </div>
    ${ui.mode === 'list' ? `<input id="q" type="search" placeholder="Find a chapter or unit…" value="${esc(ui.q)}" style="margin-bottom:10px">
      <p class="tiny mut" style="margin:0 0 8px">Tick = done (ticks everything inside). Tap the status to move it on: ${STATUS.join(' → ')}. On a phone, swipe right for done, left to step back. Long-press to select many.</p>
      <div class="treebox"><div class="tree" id="tree"></div></div><div id="bulk"></div>` : `<div class="board" id="board"></div>
      <p class="tiny mut">Drag a chapter card to another column. All its units move with it.</p>`}`;
  view.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { ui.mode = b.dataset.m; LS.set('cad.sylmode', ui.mode); render(view, params, { setTitle }); });
  view.querySelector('#selBtn')?.addEventListener('click', () => { ui.select = !ui.select; ui.sel.clear(); render(view, params, { setTitle }); });
  if (ui.mode === 'board') return board(view.querySelector('#board'), shown);
  const qi = view.querySelector('#q');
  qi.oninput = () => { ui.q = qi.value; drawTree(); };
  const treeEl = view.querySelector('#tree');
  const flat = [];
  function drawTree() {
    flat.length = 0;
    const q = ui.q.trim().toLowerCase();
    const match = n => !q || n.title.toLowerCase().includes(q) || (n.kids || []).some(match);
    const rows = [];
    const walk = (n, d) => {
      if (!match(n)) return;
      flat.push(n.id);
      rows.push(row(n, d));
      if (n.kids?.length && (ui.open.has(n.id) || q)) n.kids.forEach(k => walk(k, d + 1));
    };
    shown.forEach(p => walk(p, 0));
    treeEl.innerHTML = rows.join('') || '<div class="empty">No match.</div>';
    drawBulk();
  }
  const row = (n, d) => {
    const st = statusOf(n.id), kids = n.kids?.length;
    const ckc = st.s >= 2 ? 'y' : st.any ? 'h' : '';
    const isSel = ui.sel.has(n.id);
    const label = kids && st.partial ? 'Studying' : STATUS_SHORT[st.s];
    const cls = kids && st.partial ? 1 : st.s;
    return `<div class="tn d${Math.min(d, 3)} ${isSel ? 'sel' : ''}" data-id="${n.id}" style="padding-left:${8 + d * (innerWidth < 600 ? 12 : 22)}px">
      <button class="tog ${kids ? '' : 'none'} ${ui.open.has(n.id) ? 'open' : ''}" data-tog aria-label="Open or close">${icon('chev')}</button>
      <button class="ck ${ui.select ? (isSel ? 'y' : '') : ckc}" data-ck aria-label="${ui.select ? 'Select' : 'Tick done'}" ${readOnly() ? 'disabled' : ''}>${ui.select ? (isSel ? '✓' : '') : ckc === 'y' ? '✓' : ckc === 'h' ? '–' : ''}</button>
      <span class="nm" data-open>${d === 0 ? `<span class="dot" style="background:var(--p${n.no});margin-right:6px"></span>` : ''}${esc(n.title)}</span>
      ${kids ? `<span class="cnt num">${st.done}/${st.total}</span>${d <= 1 ? `<span class="bar"><span class="meter"><span style="width:${progress(n.id)}%"></span></span></span>` : ''}` : ''}
      <button class="st s${cls}" data-st ${readOnly() ? 'disabled' : ''} title="Change status">${label}</button>
    </div>`;
  };
  function drawBulk() {
    const b = view.querySelector('#bulk');
    if (!ui.select) { b.innerHTML = ''; return; }
    b.innerHTML = `<div class="bulk"><b>${ui.sel.size} selected</b><span class="small" style="opacity:.8">Set to:</span>
      ${STATUS.map((s, i) => `<button class="btn sm ghost" data-set="${i}" ${ui.sel.size ? '' : 'disabled'}>${s}</button>`).join('')}
      <button class="btn sm ghost" id="clr">Clear</button></div>`;
    b.querySelectorAll('[data-set]').forEach(x => x.onclick = () => {
      const n = setStatus([...ui.sel], +x.dataset.set, `${ui.sel.size} items → ${STATUS[x.dataset.set]}`);
      toast(`${n} units set to ${STATUS[x.dataset.set]}`, { action: 'Undo', onAction: undo });
      ui.sel.clear();
    });
    b.querySelector('#clr').onclick = () => { ui.sel.clear(); drawTree(); };
  }
  const saveOpen = () => LS.set('cad.open', [...ui.open]);
  treeEl.addEventListener('click', async e => {
    const r = e.target.closest('.tn'); if (!r) return;
    const id = r.dataset.id, n = nodeOf(id);
    if (e.target.closest('[data-tog]') || (e.target.closest('[data-open]') && n.kids?.length && !ui.select)) {
      ui.open.has(id) ? ui.open.delete(id) : ui.open.add(id); saveOpen(); drawTree(); return;
    }
    if (ui.select && (e.target.closest('[data-ck]') || e.target.closest('[data-open]'))) {
      if (e.shiftKey && ui.last) {
        const a = flat.indexOf(ui.last), b = flat.indexOf(id);
        flat.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => ui.sel.add(x));
      } else ui.sel.has(id) ? ui.sel.delete(id) : ui.sel.add(id);
      ui.last = id; drawTree(); return;
    }
    if (e.target.closest('[data-ck]')) {
      const st = statusOf(id);
      if (st.s >= 2) {
        if (st.total > 3 && !(await confirmBox('Untick everything inside?', `${st.total} units in "${n.title}" go back to Not started.`, 'Untick'))) return;
        setStatus([id], 0, `Unticked ${n.title}`);
      } else {
        const c = setStatus([id], 2, `Ticked ${n.title}`);
        if (c > 1) toast(`${c} units marked done`, { action: 'Undo', onAction: undo });
      }
      return;
    }
    if (e.target.closest('[data-st]')) {
      const st = statusOf(id);
      const next = (st.s + 1) % STATUS.length;
      setStatus([id], next, `${n.title} → ${STATUS[next]}`);
      return;
    }
    if (e.target.closest('[data-open]')) openNode(id);
  });
  // phone gestures: swipe and long-press
  let tx = null;
  treeEl.addEventListener('touchstart', e => {
    const r = e.target.closest('.tn'); if (!r || readOnly()) return;
    tx = { r, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, lp: setTimeout(() => { ui.select = true; ui.sel.add(r.dataset.id); tx = null; render(view, params, { setTitle }); navigator.vibrate?.(20); }, 550) };
  }, { passive: true });
  treeEl.addEventListener('touchmove', e => {
    if (!tx) return;
    const dx = e.touches[0].clientX - tx.x, dy = e.touches[0].clientY - tx.y;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clearTimeout(tx.lp);
    if (Math.abs(dy) > Math.abs(dx)) return;
    tx.dx = dx; tx.r.style.transform = `translateX(${Math.max(-90, Math.min(90, dx))}px)`;
    tx.r.style.background = dx > 40 ? 'var(--okbg)' : dx < -40 ? 'var(--card2)' : '';
  }, { passive: true });
  treeEl.addEventListener('touchend', () => {
    if (!tx) return; clearTimeout(tx.lp);
    const { r, dx } = tx; tx = null; r.style.transform = ''; r.style.background = '';
    const id = r.dataset.id, st = statusOf(id), n = nodeOf(id);
    if (dx > 70 && st.s < 2) { setStatus([id], 2, `Done: ${n.title}`); toast('Done ✓ ' + n.title, { action: 'Undo', onAction: undo }); }
    else if (dx < -70 && (st.s > 0 || st.any)) { setStatus([id], Math.max(0, st.s - 1), `Stepped back ${n.title}`); toast('Stepped back', { action: 'Undo', onAction: undo }); }
  });
  drawTree();
}

/* ---------- board ---------- */
function chaptersOf(p) {
  const out = []; const w = (n, d) => { if (/\.c[^.]+$/.test(n.id)) { out.push(n); return; } (n.kids || []).forEach(k => w(k, d + 1)); }; w(p, 0); return out;
}
function board(el, papers) {
  const cards = papers.flatMap(p => chaptersOf(p).map(c => ({ c, p })));
  const colOf = c => { const s = statusOf(c.id); return s.partial ? 1 : s.s; };
  el.innerHTML = STATUS.map((s, i) => `<div class="col" data-col="${i}"><h4><span>${s}</span><span class="num">${cards.filter(x => colOf(x.c) === i).length}</span></h4>
    ${cards.filter(x => colOf(x.c) === i).map(({ c, p }) => `<div class="kc" data-id="${c.id}" style="border-left-color:var(--p${p.no})">${esc(c.title.replace(/^Chapter /, 'Ch '))}<small>Paper ${p.no}${c.kids?.length ? ` · ${statusOf(c.id).done}/${statusOf(c.id).total} units` : ''}</small></div>`).join('')}</div>`).join('');
  if (readOnly()) return;
  let drag = null;
  el.addEventListener('pointerdown', e => {
    const k = e.target.closest('.kc'); if (!k || e.button > 0) return;
    drag = { k, x: e.clientX, y: e.clientY, ghost: null, id: k.dataset.id };
    k.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.ghost && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) {
      drag.ghost = drag.k.cloneNode(true);
      Object.assign(drag.ghost.style, { position: 'fixed', pointerEvents: 'none', zIndex: 70, width: drag.k.offsetWidth + 'px', transform: 'rotate(-2deg)', boxShadow: 'var(--shadow)' });
      document.body.append(drag.ghost); drag.k.classList.add('dragging');
    }
    if (drag.ghost) {
      drag.ghost.style.left = e.clientX - 20 + 'px'; drag.ghost.style.top = e.clientY - 16 + 'px';
      el.querySelectorAll('.col').forEach(c => c.classList.remove('over'));
      document.elementFromPoint(e.clientX, e.clientY)?.closest('.col')?.classList.add('over');
    }
  });
  el.addEventListener('pointerup', async e => {
    if (!drag) return;
    const d = drag; drag = null;
    d.ghost?.remove(); d.k.classList.remove('dragging');
    el.querySelectorAll('.col').forEach(c => c.classList.remove('over'));
    if (!d.ghost) { openNode(d.id); return; }
    const col = document.elementFromPoint(e.clientX, e.clientY)?.closest('.col'); if (!col) return;
    const to = +col.dataset.col, n = nodeOf(d.id), from = statusOf(d.id).s;
    if (to === from && !statusOf(d.id).partial) return;
    if (to < from && leavesOf(d.id).length > 3 && !(await confirmBox('Move back?', `All ${leavesOf(d.id).length} units of "${n.title}" will be set to ${STATUS[to]}.`, 'Move'))) return;
    setStatus([d.id], to, `${n.title} → ${STATUS[to]}`);
    toast(`${n.title} → ${STATUS[to]}`, { action: 'Undo', onAction: undo });
  });
}

/* ---------- chapter / unit hub ---------- */
export function openNode(id) {
  const n = nodeOf(id); if (!n) return;
  const st = statusOf(id), path = pathOf(id).slice(0, -1).map(x => x.title).join(' › ');
  const notes = Object.entries(S.state.notes).filter(([, v]) => !v.del && v.node === id);
  const links = Object.entries(S.state.links).filter(([, v]) => !v.del && v.node === id);
  const flows = Object.entries(S.state.flows).filter(([, v]) => !v.del && v.node === id);
  const leaves = new Set(leavesOf(id));
  const qs = questions().filter(q => q.node && (leaves.has(q.node) || q.node === id || q.node.startsWith(id + '.')));
  const doc = n.doc ? docById(n.doc) : null;
  const m = modal(`
    <p class="tiny mut" style="margin:0 0 4px">${esc(path)}</p>
    <h2>${esc(n.title)}</h2>
    <div class="seg" style="margin:8px 0 14px;flex-wrap:wrap">${STATUS.map((s, i) => `<button data-s="${i}" class="${!st.partial && st.s === i ? 'on' : ''}" ${readOnly() ? 'disabled' : ''}>${s}</button>`).join('')}</div>
    <div class="grid g2">
      <div class="card"><b>Study material</b><div class="small mut" style="margin:4px 0 10px">${doc ? esc(doc.title) : n.kids?.length ? `${n.kids.length} parts inside` : 'No ICAI file linked'}</div>
        ${doc ? `<a class="btn sm" href="#reader/${doc.id}">${icon('library')} Read</a>` : ''}</div>
      <div class="card"><b>Practice</b><div class="small mut" style="margin:4px 0 10px">${qs.length} ICAI question${qs.length === 1 ? '' : 's'} tagged here</div>
        ${qs.length ? `<a class="btn sm soft" href="#practice/node/${id}">Practise these</a>` : ''}</div>
    </div>
    <h4 style="margin-top:16px">My notes</h4>
    ${notes.length ? notes.map(([nid, v]) => `<div class="note small" style="margin-bottom:6px">${esc(textOf(v.html).slice(0, 220))}${textOf(v.html).length > 220 ? '…' : ''}</div>`).join('') : '<p class="small mut">No notes yet.</p>'}
    <h4>Links</h4>
    ${links.length ? links.map(([, v]) => `<div class="small"><a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.title || v.url)}</a></div>`).join('') : '<p class="small mut">No links yet.</p>'}
    ${flows.length ? `<h4>Flow diagrams</h4>${flows.map(([fid, v]) => `<a class="small" href="#flow/${fid}">${esc(v.title || 'Flow')}</a>`).join('<br>')}` : ''}
    <div class="row-end">
      <a class="btn ghost" href="#notes/node/${id}">${icon('notes')} Notes &amp; links</a>
      <a class="btn ghost" href="#flow/new/${id}">${icon('flow')} New flow</a>
      <button class="btn" data-close>Close</button>
    </div>`, { wide: true });
  m.el.querySelectorAll('a').forEach(a => a.addEventListener('click', () => m.close()));
  m.el.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { setStatus([id], +b.dataset.s, `${n.title} → ${STATUS[b.dataset.s]}`); m.close(); });
}
