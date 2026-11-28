// Simple flow-diagram maker: boxes and arrows you draw yourself for a topic.
import { S, commit, readOnly, nodeOf } from '../store.js';
import { esc, modal, now, uid, debounce, toast, confirmBox } from '../util.js';
import { icon } from '../icons.js';

export const keep = true;
const W = 1400, H = 900;

export async function render(view, params, { setTitle }) {
  let id = params[0], node = params[1];
  if (id === 'new') {
    if (readOnly()) { view.innerHTML = '<div class="empty">Read-only view.</div>'; return; }
    const fid = uid('f');
    commit(st => { st.flows[fid] = { node: node || null, title: nodeOf(node)?.title || 'New flow', boxes: [{ id: 'b1', x: 80, y: 60, text: 'Start here', c: '' }], arrows: [], t: now() }; }, { silent: true });
    history.replaceState(null, '', '#flow/' + fid); id = fid;
  }
  const f = S.state.flows[id];
  if (!f || f.del) { view.innerHTML = '<div class="empty"><h3>Flow not found</h3><a class="btn" href="#notes">Notes</a></div>'; return; }
  const ro = readOnly();
  let data = JSON.parse(JSON.stringify(f)), sel = null, linkFrom = null;
  setTitle('Flow diagram', f.node ? `<a class="btn sm ghost" href="#notes/node/${f.node}">Back to notes</a>` : '');
  view.innerHTML = `
    <div class="spread" style="margin-bottom:10px"><input id="ft" value="${esc(data.title)}" style="max-width:480px;font-weight:600" ${ro ? 'disabled' : ''} aria-label="Title">
      ${ro ? '' : `<div class="row"><button class="btn sm" id="ab">${icon('plus')} Box</button><button class="btn sm ghost" id="lk">→ Connect</button>
      <select id="cl" style="width:auto"><option value="">Blue</option><option value="green">Green</option><option value="amber">Amber</option><option value="red">Red</option></select>
      <button class="btn sm ghost" id="dl">Delete</button><button class="btn sm ghost" id="del">${icon('x')} Delete flow</button></div>`}</div>
    <p class="tiny mut">${ro ? '' : 'Drag boxes to move. Double-click (or double-tap) a box to change its text. To connect: select a box, press Connect, then tap the next box. Saved automatically.'}</p>
    <div style="overflow:auto;border-radius:14px"><div class="flow" id="fc" style="width:${W}px;height:${H}px"><svg id="fs" viewBox="0 0 ${W} ${H}"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs><g id="ag" style="color:var(--mut)"></g></svg></div></div>`;
  const fc = view.querySelector('#fc'), ag = view.querySelector('#ag');
  const save = debounce(() => { if (!ro) commit(st => { st.flows[id] = { ...data, t: now() }; }, { silent: true }); }, 700);
  const draw = () => {
    fc.querySelectorAll('.fbox').forEach(b => b.remove());
    data.boxes.forEach(b => {
      const el = document.createElement('div');
      el.className = 'fbox' + (sel === b.id ? ' sel' : ''); el.dataset.id = b.id; if (b.c) el.dataset.c = b.c;
      el.style.left = b.x + 'px'; el.style.top = b.y + 'px'; el.textContent = b.text;
      fc.append(el);
    });
    requestAnimationFrame(arrows);
  };
  const center = id => { const el = fc.querySelector(`.fbox[data-id="${id}"]`); if (!el) return null; return { x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2, w: el.offsetWidth / 2, h: el.offsetHeight / 2 }; };
  const edge = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y; const s = Math.min(Math.abs(a.w / (dx || 1e-6)), Math.abs(a.h / (dy || 1e-6))); return { x: a.x + dx * s, y: a.y + dy * s }; };
  const arrows = () => {
    ag.innerHTML = data.arrows.map(([p, q]) => { const a = center(p), b = center(q); if (!a || !b) return ''; const s = edge(a, b), e = edge(b, a);
      return `<line x1="${s.x}" y1="${s.y}" x2="${e.x}" y2="${e.y}" stroke="currentColor" stroke-width="2" marker-end="url(#ah)"/>`; }).join('');
  };
  draw();
  if (ro) return;
  view.querySelector('#ft').oninput = e => { data.title = e.target.value; save(); };
  view.querySelector('#ab').onclick = () => {
    const last = data.boxes.find(b => b.id === sel) || data.boxes.at(-1);
    const nb = { id: uid('b'), x: (last?.x || 60), y: (last?.y || 0) + 90, text: 'New step', c: last?.c || '' };
    data.boxes.push(nb); if (last) data.arrows.push([last.id, nb.id]); sel = nb.id; draw(); save();
  };
  view.querySelector('#lk').onclick = () => { if (!sel) { toast('Select the first box, then press Connect'); return; } linkFrom = sel; toast('Now tap the box to connect to'); };
  view.querySelector('#cl').onchange = e => { const b = data.boxes.find(x => x.id === sel); if (b) { b.c = e.target.value; draw(); save(); } };
  view.querySelector('#dl').onclick = () => { if (!sel) return; data.boxes = data.boxes.filter(b => b.id !== sel); data.arrows = data.arrows.filter(a => !a.includes(sel)); sel = null; draw(); save(); };
  view.querySelector('#del').onclick = async () => { if (await confirmBox('Delete this flow?', 'This cannot be undone.', 'Delete', true)) { commit(st => { st.flows[id] = { ...st.flows[id], del: true, t: now() }; }); location.hash = f.node ? 'notes/node/' + f.node : 'notes'; } };
  let drag = null, lastTap = 0;
  fc.addEventListener('pointerdown', e => {
    const el = e.target.closest('.fbox');
    if (!el) { sel = null; draw(); return; }
    const b = data.boxes.find(x => x.id === el.dataset.id);
    if (linkFrom && linkFrom !== b.id) { if (!data.arrows.some(a => a[0] === linkFrom && a[1] === b.id)) data.arrows.push([linkFrom, b.id]); linkFrom = null; sel = b.id; draw(); save(); return; }
    const t = Date.now();
    if (t - lastTap < 350 && sel === b.id) { edit(b); lastTap = 0; return; }
    lastTap = t; sel = b.id;
    drag = { b, ox: e.clientX - b.x, oy: e.clientY - b.y, el, moved: false };
    el.setPointerCapture(e.pointerId);
    fc.querySelectorAll('.fbox').forEach(x => x.classList.toggle('sel', x === el));
  });
  fc.addEventListener('pointermove', e => {
    if (!drag) return; drag.moved = true;
    drag.b.x = Math.max(0, Math.min(W - 120, e.clientX - drag.ox)); drag.b.y = Math.max(0, Math.min(H - 40, e.clientY - drag.oy));
    drag.el.style.left = drag.b.x + 'px'; drag.el.style.top = drag.b.y + 'px'; arrows();
  });
  fc.addEventListener('pointerup', () => { if (drag?.moved) save(); drag = null; });
  const edit = b => {
    const m = modal(`<h3>Box text</h3><textarea id="bt">${esc(b.text)}</textarea><div class="row-end"><button class="btn ghost" data-close>Cancel</button><button class="btn" id="bs">Save</button></div>`);
    m.el.querySelector('#bs').onclick = () => { b.text = m.el.querySelector('#bt').value.trim() || ' '; m.close(); draw(); save(); };
  };
}
