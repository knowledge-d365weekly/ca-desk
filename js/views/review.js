// Mentor: check auto-split questions against the ICAI page; fix boundaries, chapter, MCQ key; mark checked.
import { S, questions, loadQuestions, docById, loadContent, papersFor, nodeOf } from '../store.js';
import { gh, login } from '../gh.js';
import { esc, toast, now, modal, confirmBox } from '../util.js';
import { openDoc, renderPage, renderRegions } from '../pdf.js';
import { isMentor } from '../app.js';

export const keep = true;
const ui = { doc: '', only: 'todo' };

async function saveFix(updates) {
  for (let i = 0; i < 3; i++) {
    const cur = await gh.readJSON('content/qfix.json');
    const data = cur?.data || { items: {} };
    for (const [id, f] of Object.entries(updates)) data.items[id] = { ...(data.items[id] || {}), ...f, by: login(), at: now() };
    try { await gh.writeJSON('content/qfix.json', data, cur?.sha, `question check (${Object.keys(updates).length})`); S.content.qfix = data; return; }
    catch (e) { if (e.status !== 409 && e.status !== 422) throw e; }
  }
  throw new Error('Could not save: please try again');
}

export async function render(view, _p, { setTitle }) {
  setTitle('Check questions');
  if (!isMentor()) { view.innerHTML = '<div class="empty">Only mentors can check questions.</div>'; return; }
  await loadQuestions();
  const all = questions();
  const byDoc = {};
  all.forEach(q => (byDoc[q.doc] ||= []).push(q));
  const docIds = Object.keys(byDoc).sort((a, b) => (docById(a)?.title || a).localeCompare(docById(b)?.title || b));
  if (!ui.doc || !byDoc[ui.doc]) ui.doc = docIds[0] || '';
  const list = (byDoc[ui.doc] || []).filter(q => ui.only === 'all' || !q.verified);
  const done = (byDoc[ui.doc] || []).filter(q => q.verified).length;
  view.innerHTML = `
    <div class="card white" style="margin-bottom:12px"><div class="row">
      <select id="dsel" style="max-width:520px">${docIds.map(d => { const n = byDoc[d].length, v = byDoc[d].filter(q => q.verified).length; return `<option value="${d}" ${d === ui.doc ? 'selected' : ''}>${esc(docById(d)?.title || d)} (${v}/${n} checked)</option>`; }).join('')}</select>
      <div class="seg"><button data-o="todo" class="${ui.only === 'todo' ? 'on' : ''}">To check</button><button data-o="all" class="${ui.only === 'all' ? 'on' : ''}">All</button></div>
      <span class="small mut">${done} of ${(byDoc[ui.doc] || []).length} checked</span>
      ${list.length ? `<button class="btn sm ghost" id="okall">Mark all shown as checked</button>` : ''}</div>
      <p class="tiny mut" style="margin:8px 0 0">Look at each question and answer as the student will see it. If something is cut off or belongs to the wrong chapter, press Fix.</p></div>
    <div class="grid" id="ql"></div>`;
  view.querySelector('#dsel').onchange = e => { ui.doc = e.target.value; render(view, _p, { setTitle }); };
  view.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { ui.only = b.dataset.o; render(view, _p, { setTitle }); });
  view.querySelector('#okall')?.addEventListener('click', async () => {
    if (!(await confirmBox('Mark all as checked?', `${list.length} questions will show “Checked” to students. Only do this after looking at each one.`, 'Mark checked'))) return;
    await saveFix(Object.fromEntries(list.map(q => [q.id, { verified: true, qpath: q.path }]))); toast('Saved'); render(view, _p, { setTitle });
  });
  const host = view.querySelector('#ql');
  const doc = docById(ui.doc);
  let pdf = null;
  try { pdf = await openDoc(doc); } catch (e) { host.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  for (const q of list.slice(0, 40)) {
    const card = document.createElement('div'); card.className = 'card white';
    card.innerHTML = `<div class="spread"><b>${esc(q.label || q.id)}</b><span class="small mut">${esc(q.kind)}${q.key ? ' · key ' + esc(q.key) : ''}${q.marks ? ' · ' + q.marks + ' marks' : ''} · ${esc(nodeOf(q.node)?.title || 'no chapter')}</span>
      <div class="row"><button class="btn sm ghost" data-fix>Fix</button><button class="btn sm ok" data-ok>${q.verified ? 'Checked ✓' : 'Looks right'}</button></div></div>
      <div class="grid g2" style="margin-top:8px"><div><div class="tiny mut">Question</div><div class="qbody" data-q></div></div><div><div class="tiny mut">ICAI answer</div><div class="qbody" data-a></div></div></div>`;
    host.append(card);
    const w = Math.min(420, card.clientWidth / 2 - 30);
    renderRegions(pdf, q.q || [], card.querySelector('[data-q]'), w).catch(() => { });
    if (q.a?.regions?.length) openDoc(docById(q.a.doc) || doc, q.a.path).then(p => renderRegions(p, q.a.regions, card.querySelector('[data-a]'), w)).catch(() => { });
    else card.querySelector('[data-a]').innerHTML = '<p class="small err">No answer found</p>';
    card.querySelector('[data-ok]').onclick = async () => { await saveFix({ [q.id]: { verified: true, qpath: q.path } }); card.remove(); toast('Checked'); };
    card.querySelector('[data-fix]').onclick = () => fix(q, doc, pdf, () => render(view, _p, { setTitle }));
  }
  if (list.length > 40) host.insertAdjacentHTML('beforeend', `<p class="small mut">Showing 40 of ${list.length}. Check these, then the next ones appear.</p>`);
  if (!list.length) host.innerHTML = '<div class="empty"><h3>All checked here</h3><p>Pick another document above.</p></div>';
}

function fix(q, doc, pdf, done) {
  const regions = JSON.parse(JSON.stringify(q.q || [{ p: 1, y0: 0, y1: 200 }]));
  const ans = JSON.parse(JSON.stringify(q.a?.regions || []));
  const p = papersFor().find(x => String(x.no) === String(q.paper));
  const nodes = []; const w = n => { if (n !== p) nodes.push(n); (n.kids || []).forEach(w); }; if (p) w(p);
  let target = { list: regions, i: 0, end: 0 };
  const m = modal(`<h3>Fix: ${esc(q.label || q.id)}</h3>
    <div class="grid g2">
      <div><label>Label</label><input id="fl" value="${esc(q.label || '')}"></div>
      <div><label>Kind</label><select id="fk">${[['q', 'Question'], ['mcq', 'MCQ'], ['illus', 'Illustration']].map(([k, l]) => `<option value="${k}" ${q.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div><label>Chapter / unit</label><select id="fn"><option value="">— none —</option>${nodes.map(n => `<option value="${n.id}" ${q.node === n.id ? 'selected' : ''}>${esc(n.title)}</option>`).join('')}</select></div>
      <div class="grid g2"><div><label>Marks</label><input id="fm" type="number" value="${q.marks || ''}"></div><div><label>MCQ key</label><select id="fy"><option value=""></option>${['a', 'b', 'c', 'd'].map(k => `<option ${q.key === k ? 'selected' : ''}>${k}</option>`).join('')}</select></div></div>
    </div>
    <h4 style="margin-top:14px">Where it is on the page</h4>
    <p class="tiny mut">Pick a part below, then click the page: first click = top edge, second click = bottom edge.</p>
    <div id="rg"></div>
    <div class="row" style="margin:8px 0"><span class="small">Page</span><input id="pgn" type="number" min="1" max="${pdf.numPages}" style="width:80px"><span class="small mut" id="pgw"></span></div>
    <div style="position:relative;display:inline-block;background:#fff" id="pgbox"><canvas id="pgc"></canvas><div id="ov" style="position:absolute;inset:0"></div></div>
    <div class="row-end"><button class="btn danger" id="fh">Not a question: hide</button><button class="btn ghost" data-close>Cancel</button><button class="btn" id="fsv">Save &amp; mark checked</button></div>`, { wide: true });
  const el = m.el, pgc = el.querySelector('#pgc'), ov = el.querySelector('#ov'), pgn = el.querySelector('#pgn');
  let scale = 1, curDoc = pdf;
  const ansDoc = q.a?.doc ? docById(q.a.doc) : doc;
  const drawRegs = () => {
    el.querySelector('#rg').innerHTML = [['Question', regions], ['Answer', ans]].map(([l, arr]) => `<div class="row small" style="margin:4px 0"><b style="width:70px">${l}</b>${arr.map((r, i) => `<button class="chip ${target.list === arr && target.i === i ? 'on' : ''}" data-l="${l}" data-i="${i}">p.${r.p} · ${Math.round(r.y0)}–${Math.round(r.y1)}</button>`).join('')}<button class="chip" data-add="${l}">+ part</button>${arr.length ? `<button class="chip" data-rm="${l}">− last</button>` : ''}</div>`).join('');
    el.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { target = { list: b.dataset.l === 'Question' ? regions : ans, i: +b.dataset.i, end: 0 }; show(target.list[target.i].p); drawRegs(); });
    el.querySelectorAll('[data-add]').forEach(b => b.onclick = () => { const arr = b.dataset.add === 'Question' ? regions : ans; const last = arr.at(-1) || regions.at(-1); arr.push({ p: (last?.p || 1) + (arr.length ? 1 : 0), y0: 0, y1: 300 }); target = { list: arr, i: arr.length - 1, end: 0 }; show(arr.at(-1).p); drawRegs(); });
    el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { const arr = b.dataset.rm === 'Question' ? regions : ans; arr.pop(); target = { list: regions, i: 0, end: 0 }; drawRegs(); show(regions[0]?.p || 1); });
    paintOv();
  };
  const paintOv = () => {
    const pg = +pgn.value;
    ov.innerHTML = [[regions, 'rgba(47,91,234,.18)', '#2f5bea'], [ans, 'rgba(18,163,127,.18)', '#12a37f']].map(([arr, bg, bd]) => arr.map(r => r.p === pg ? `<div style="position:absolute;left:0;right:0;top:${r.y0 * scale}px;height:${(r.y1 - r.y0) * scale}px;background:${bg};border:2px solid ${bd}"></div>` : '').join('')).join('');
  };
  const show = async n => {
    curDoc = target.list === ans && ansDoc && ansDoc.id !== doc.id ? await openDoc(ansDoc, q.a.path) : pdf;
    pgn.value = n; pgn.max = curDoc.numPages;
    const r = await renderPage(curDoc, n, pgc, Math.min(760, el.clientWidth - 50)); scale = r.scale;
    el.querySelector('#pgw').textContent = target.list === ans ? `(${esc(ansDoc?.title || '')})` : '';
    paintOv();
  };
  pgn.onchange = () => { target.list[target.i] && (target.list[target.i].p = +pgn.value); show(+pgn.value); drawRegs(); };
  ov.onclick = e => {
    const r = target.list[target.i]; if (!r) return;
    const y = (e.clientY - ov.getBoundingClientRect().top) / scale;
    r.p = +pgn.value;
    if (target.end === 0) { r.y0 = y; r.y1 = Math.max(r.y1, y + 20); target.end = 1; } else { r.y1 = Math.max(y, r.y0 + 10); target.end = 0; }
    drawRegs();
  };
  drawRegs(); show(regions[0]?.p || 1);
  el.querySelector('#fsv').onclick = async () => {
    const g = id => el.querySelector(id).value;
    try {
      await saveFix({ [q.id]: { label: g('#fl'), kind: g('#fk'), node: g('#fn') || null, marks: +g('#fm') || null, key: g('#fy') || null, q: regions, a: { ...(q.a || { doc: doc.id }), regions: ans }, verified: true, qpath: q.path } });
      toast('Saved'); m.close(); done();
    } catch (e) { toast(e.message, { bad: true }); }
  };
  el.querySelector('#fh').onclick = async () => { await saveFix({ [q.id]: { hide: true } }); toast('Hidden from practice'); m.close(); done(); };
}
