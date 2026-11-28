// Revision: Final notes builder (combine summaries, page notes, highlights, links, flows, starred questions) and last-week / last-day packs.
import { S, commit, readOnly, nodeOf, papersFor, leavesOf, questions, loadQuestions, docById, statusOf } from '../store.js';
import { esc, now, toast, textOf, dkey, daysBetween } from '../util.js';
import { icon } from '../icons.js';
import { drawQuestion } from './practice.js';
import { firstExam } from '../plan.js';

export const keep = true;

export async function render(view, params, { setTitle }) {
  const [mode, a] = params;
  await loadQuestions();
  if (mode === 'final') return finalNotes(view, a, setTitle);
  if (mode === 'pack') return pack(view, a, params[2], setTitle);
  setTitle('Revision');
  const qs = questions();
  const star = qs.filter(q => S.state.q[q.id]?.star), vstar = qs.filter(q => S.state.q[q.id]?.star > 1);
  const miss = qs.filter(q => ['miss', 'part'].includes(S.state.q[q.id]?.r));
  const left = daysBetween(dkey(), firstExam());
  view.innerHTML = `
  ${left <= 10 && left >= 0 ? `<div class="card hero" style="margin-bottom:14px"><b>${left} day${left === 1 ? '' : 's'} to go.</b> <span class="mut">${left <= 1 ? 'Use the last-day pack: only what you marked very important.' : 'Time for the last-week pack.'}</span></div>` : ''}
  <div class="grid g3">
    <div class="card"><h3>Final notes</h3><p class="small mut">Your summaries, page notes, highlights, links, flows and ⭐ questions, combined chapter by chapter. Reorder, hide, print.</p><a class="btn" href="#revision/final">Open final notes</a></div>
    <div class="card" style="border:2px solid var(--hi)"><h3>Last-week pack</h3><p class="small mut">All ⭐ and missed/partly questions (${new Set([...star, ...miss]).size}) + your final notes, paper by paper.</p><a class="btn" href="#revision/pack/week">Start</a></div>
    <div class="card"><h3>Last-day pack</h3><p class="small mut">Only ⭐⭐ very important questions (${vstar.length}) + chapter summaries. Tap ★ twice on a question to add it.</p><a class="btn" href="#revision/pack/day">Start</a></div>
  </div>
  <div class="grid g2" style="margin-top:14px">
    <div class="card"><div class="spread"><span><b>Retry missed questions</b><br><span class="small mut">${miss.length} to retry</span></span><a class="btn soft" href="#practice/retry">Retry</a></div></div>
    <div class="card"><b>Revision status</b>${papersFor().map(p => { const ls = leavesOf(p.id); const r1 = ls.filter(l => (S.state.nodes[l]?.s || 0) >= 3).length; return `<div class="prow"><span>Paper ${p.no}</span><div class="meter"><span style="width:${ls.length ? r1 * 100 / ls.length : 0}%;background:var(--p${p.no})"></span></div><span class="n num tiny">${r1}/${ls.length}</span></div>`; }).join('')}<p class="tiny mut">Share of units marked Revised ×1 or more.</p></div>
  </div>`;
}

/* gather everything for one paper in syllabus order */
function gather(p) {
  const out = [];
  const qs = questions();
  const walk = n => {
    const items = [];
    const sum = S.state.notes['sum:' + n.id];
    if (sum && !sum.del && textOf(sum.html).trim()) items.push({ key: 'sum:' + n.id, kind: 'Summary', html: sum.html });
    Object.entries(S.state.notes).forEach(([k, v]) => { if (!v.del && v.node === n.id && !k.startsWith('sum:')) items.push({ key: 'n:' + k, kind: `Page note · p.${v.page || ''}`, html: v.html, link: v.doc ? `#reader/${v.doc}/${v.page}` : '' }); });
    Object.entries(S.state.hl).forEach(([k, h]) => { if (!h.del && h.node === n.id) items.push({ key: 'h:' + k, kind: `Highlight · p.${h.page}`, html: `<mark>${esc(h.text)}</mark>${h.note ? `<div class="tiny mut">✎ ${esc(h.note)}</div>` : ''}`, link: `#reader/${h.doc}/${h.page}` }); });
    Object.entries(S.state.links).forEach(([k, l]) => { if (!l.del && l.node === n.id) items.push({ key: 'l:' + k, kind: 'Link', html: `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title || l.url)}</a>${l.why ? ` <span class="mut">${esc(l.why)}</span>` : ''}` }); });
    Object.entries(S.state.flows).forEach(([k, f]) => { if (!f.del && f.node === n.id) items.push({ key: 'f:' + k, kind: 'Flow diagram', html: `<a href="#flow/${k}">${esc(f.title || 'Flow')}</a>` }); });
    qs.filter(q => q.node === n.id && S.state.q[q.id]?.star).forEach(q => items.push({ key: 'q:' + q.id, kind: S.state.q[q.id].star > 1 ? 'Question ⭐⭐' : 'Question ⭐', html: `<a href="#practice/one/${q.id}">${esc(q.label || 'Question')}</a> <span class="tiny mut">${esc(docById(q.doc)?.title || '')}</span>` }));
    if (items.length) out.push({ node: n, items });
    (n.kids || []).forEach(walk);
  };
  walk(p);
  const stray = qs.filter(q => String(q.paper) === String(p.no) && !q.node && S.state.q[q.id]?.star);
  if (stray.length) out.push({ node: { id: p.id + '.other', title: 'Starred questions without a chapter' }, items: stray.map(q => ({ key: 'q:' + q.id, kind: 'Question ⭐', html: `<a href="#practice/one/${q.id}">${esc(q.label || 'Question')}</a> <span class="tiny mut">${esc(docById(q.doc)?.title || '')}</span>` })) });
  return out;
}

function finalNotes(view, pid, setTitle) {
  const papers = papersFor();
  const p = papers.find(x => x.id === pid) || papers[0];
  setTitle('Final notes', `<button class="btn sm ghost" id="prt">${icon('print')} Print</button>`);
  const F = S.state.final[p.id] || { order: [], hidden: [] };
  const hidden = new Set(F.hidden || []);
  const groups = gather(p);
  // apply saved order inside each chapter
  const ord = new Map((F.order || []).map((k, i) => [k, i]));
  groups.forEach(g => g.items.sort((a, b) => (ord.get(a.key) ?? 1e6) - (ord.get(b.key) ?? 1e6)));
  const save = (fn) => commit(st => { const cur = st.final[p.id] || { order: [], hidden: [] }; st.final[p.id] = { ...fn(cur), t: now() }; }, { silent: true });
  view.innerHTML = `
  <div class="chips noprint" style="margin-bottom:12px">${papers.map(x => `<a class="chip ${x.id === p.id ? 'on' : ''}" href="#revision/final/${x.id}">Paper ${x.no}</a>`).join('')}</div>
  <h2>${esc(p.title)}: final notes</h2>
  <p class="small mut noprint">Everything you wrote, highlighted, saved and starred, in syllabus order. Use ↑ ↓ to reorder inside a chapter and the eye to leave something out of the print.</p>
  ${groups.length ? groups.map(g => `<div class="card white" style="margin-bottom:12px"><h3>${esc(g.node.title)} ${statusOf(g.node.id).s >= 3 ? '<span class="badge ok">revised</span>' : ''}</h3>
    ${g.items.map((it, i) => `<div class="li ${hidden.has(it.key) ? 'noprint' : ''}" style="${hidden.has(it.key) ? 'opacity:.4' : ''}" data-k="${esc(it.key)}">
      <div class="grow"><div class="tiny mut">${esc(it.kind)}${it.link ? ` · <a href="${it.link}">source</a>` : ''}</div><div class="small">${it.html}</div></div>
      ${readOnly() ? '' : `<div class="row noprint" style="flex-wrap:nowrap"><button class="btn sm ghost icon" data-up ${i ? '' : 'disabled'} aria-label="Move up">↑</button><button class="btn sm ghost icon" data-dn ${i < g.items.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button><button class="btn sm ghost icon" data-hide aria-label="Hide or show">${hidden.has(it.key) ? '🙈' : '👁'}</button></div>`}</div>`).join('')}</div>`).join('')
    : `<div class="empty"><h3>Nothing here yet</h3><p>Write summaries in <a href="#notes">Notes</a>, highlight while reading, and star questions in Practice. They collect here automatically.</p></div>`}`;
  document.querySelector('#prt')?.addEventListener('click', () => window.print());
  view.querySelectorAll('[data-k]').forEach(row => {
    const k = row.dataset.k;
    const g = groups.find(x => x.items.some(i => i.key === k));
    const keys = groups.flatMap(x => x.items.map(i => i.key));
    const move = d => { const arr = g.items.map(i => i.key); const i = arr.indexOf(k); [arr[i], arr[i + d]] = [arr[i + d], arr[i]];
      const others = keys.filter(x => !arr.includes(x)); save(c => ({ ...c, order: [...others, ...arr] })); finalNotes(view, p.id, setTitle); };
    row.querySelector('[data-up]')?.addEventListener('click', () => move(-1));
    row.querySelector('[data-dn]')?.addEventListener('click', () => move(1));
    row.querySelector('[data-hide]')?.addEventListener('click', () => { save(c => { const h = new Set(c.hidden || []); h.has(k) ? h.delete(k) : h.add(k); return { ...c, hidden: [...h] }; }); finalNotes(view, p.id, setTitle); });
  });
}

async function pack(view, kind, pid, setTitle) {
  const papers = papersFor();
  const p = papers.find(x => x.id === pid) || papers[0];
  setTitle(kind === 'day' ? 'Last-day pack' : 'Last-week pack');
  const qs = questions().filter(q => String(q.paper) === String(p.no));
  const me = q => S.state.q[q.id] || {};
  const pick = kind === 'day' ? qs.filter(q => me(q).star > 1) : qs.filter(q => me(q).star || ['miss', 'part'].includes(me(q).r));
  const groups = gather(p).map(g => ({ ...g, items: g.items.filter(i => kind === 'day' ? i.kind === 'Summary' : !i.key.startsWith('q:')) })).filter(g => g.items.length);
  view.innerHTML = `
  <div class="chips" style="margin-bottom:12px">${papers.map(x => `<a class="chip ${x.id === p.id ? 'on' : ''}" href="#revision/pack/${kind}/${x.id}">Paper ${x.no}</a>`).join('')}</div>
  <div class="grid g2" style="align-items:start">
    <div><h3>${kind === 'day' ? 'Your chapter summaries' : 'Your final notes'}</h3>${groups.map(g => `<div class="card white" style="margin-bottom:10px"><b>${esc(g.node.title)}</b>${g.items.map(i => `<div class="small" style="margin-top:6px">${i.html}</div>`).join('')}</div>`).join('') || '<p class="mut small">No notes for this paper yet.</p>'}</div>
    <div><div class="spread"><h3 style="margin:0">Questions (${pick.length})</h3>${pick.length ? '<button class="btn sm" id="start">Go one by one</button>' : ''}</div>
      <p class="small mut">${kind === 'day' ? 'Only questions marked ⭐⭐.' : '⭐ questions and the ones you missed or got partly.'}</p>
      <div id="qq"></div>${!pick.length ? `<div class="empty">${kind === 'day' ? 'Tap ★ twice on a question in Practice to mark it very important.' : 'Star questions or rate yourself in Practice to fill this.'}</div>` : ''}</div>
  </div>`;
  let i = 0;
  const host = view.querySelector('#qq');
  const one = () => {
    host.innerHTML = `<div class="spread" style="margin:8px 0"><b class="num">${i + 1} / ${pick.length}</b><div class="row"><button class="btn sm ghost" id="pv" ${i ? '' : 'disabled'}>‹</button><button class="btn sm" id="nx">${i < pick.length - 1 ? 'Next ›' : 'Done'}</button></div></div><div id="qx"></div>`;
    drawQuestion(host.querySelector('#qx'), pick[i]);
    host.querySelector('#pv').onclick = () => { i--; one(); };
    host.querySelector('#nx').onclick = () => { if (i < pick.length - 1) { i++; one(); } else { host.innerHTML = '<div class="card"><b>Pack finished for this paper.</b> Pick the next paper above.</div>'; toast('Nice work'); } };
  };
  view.querySelector('#start')?.addEventListener('click', one);
}
