// Practice: one ICAI question at a time with the ICAI answer, MCQ quiz, question-paper builder. No generated content.
import { S, questions, loadQuestions, docById, commit, readOnly, nodeOf, leavesOf, papersFor, pathOf } from '../store.js';
import { gh, login } from '../gh.js';
import { esc, modal, toast, now, uid, confirmBox } from '../util.js';
import { icon } from '../icons.js';
import { openDoc, renderRegions } from '../pdf.js';
import { TYPES } from './library.js';

export const keep = true;
const F = { paper: 'all', src: 'all', kind: 'all', node: '', star: false, miss: false, fresh: false };
const SRC = { sm: 'Study material', rtp: 'RTP', mtp: 'MTP', pyq: 'Past papers', other: 'Other' };
const KIND = { mcq: 'MCQ', q: 'Question', illus: 'Illustration' };
const typeOf = q => { const t = docById(q.doc)?.type || 'other'; return t === 'sm-extra' ? 'sm' : t === 'sa' ? 'pyq' : t; };

export async function render(view, params, ctx) {
  const [mode, arg] = params;
  ctx.setTitle('Practice', `<a class="btn sm ${!mode ? '' : 'ghost'}" href="#practice">Questions</a><a class="btn sm ${mode === 'quiz' ? '' : 'ghost'}" href="#practice/quiz">MCQ quiz</a><a class="btn sm ${mode === 'paper' ? '' : 'ghost'}" href="#practice/paper">Build a paper</a>`);
  view.innerHTML = '<div class="loading"><span class="spin"></span>Loading ICAI questions…</div>';
  await loadQuestions();
  const all = questions();
  if (!all.length) {
    view.innerHTML = `<div class="card center"><h3>The question bank is not built yet</h3>
      <p class="mut">The weekly ICAI job reads each RTP, MTP, past paper and study-material chapter and splits it into single questions with their ICAI answers. It runs after the PDFs are archived. You can start it from Library → “Check ICAI now”.</p>
      <a class="btn" href="#library">Go to Library</a></div>`;
    return;
  }
  if (mode === 'quiz') return quizSetup(view, all);
  if (mode === 'paper') return paperSetup(view, all);
  if (mode === 'retry') { Object.assign(F, { miss: true, star: false, fresh: false, node: '' }); }
  if (mode === 'node') { Object.assign(F, { node: arg, paper: 'all', miss: false, star: false }); }
  if (mode === 'one') { const q = all.find(x => x.id === arg); if (q) return session(view, [q], 0, 'Question'); }
  filters(view, all);
}

function pick(all) {
  const leaves = F.node ? new Set(leavesOf(F.node)) : null;
  return all.filter(q => {
    const me = S.state.q[q.id] || {};
    if (F.paper !== 'all' && String(q.paper) !== F.paper) return false;
    if (F.src !== 'all' && typeOf(q) !== F.src) return false;
    if (F.kind !== 'all' && q.kind !== F.kind) return false;
    if (leaves && !(q.node && (leaves.has(q.node) || q.node === F.node || q.node.startsWith(F.node + '.')))) return false;
    if (F.star && !me.star) return false;
    if (F.miss && !(me.r === 'miss' || me.r === 'part')) return false;
    if (F.fresh && me.r) return false;
    return true;
  });
}

function filters(view, all) {
  const papers = papersFor();
  const chapters = F.paper !== 'all' ? chaptersFor(F.paper) : [];
  const list = pick(all);
  const done = list.filter(q => S.state.q[q.id]?.r).length;
  view.innerHTML = `
  <div class="card white">
    <div class="chips" style="margin-bottom:8px">${[['all', 'All papers'], ...papers.map(p => [String(p.no), 'Paper ' + p.no])].map(([k, l]) => `<button class="chip ${F.paper === k ? 'on' : ''}" data-f="paper" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="chips" style="margin-bottom:8px">${[['all', 'All sources'], ...Object.entries(SRC)].map(([k, l]) => `<button class="chip ${F.src === k ? 'on' : ''}" data-f="src" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="chips" style="margin-bottom:8px">${[['all', 'All kinds'], ...Object.entries(KIND)].map(([k, l]) => `<button class="chip ${F.kind === k ? 'on' : ''}" data-f="kind" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="row">
      ${chapters.length ? `<select id="ch" style="max-width:420px"><option value="">All chapters</option>${chapters.map(c => `<option value="${c.id}" ${F.node === c.id ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</select>` : F.node ? `<span class="chip on">${esc(nodeOf(F.node)?.title || '')} <button class="star" id="clrnode" aria-label="Clear">×</button></span>` : ''}
      <button class="chip ${F.star ? 'on' : ''}" data-t="star">⭐ Important</button>
      <button class="chip ${F.miss ? 'on' : ''}" data-t="miss">Missed / partly</button>
      <button class="chip ${F.fresh ? 'on' : ''}" data-t="fresh">Not tried yet</button>
    </div>
  </div>
  <div class="spread" style="margin:14px 0 8px"><b>${list.length} question${list.length === 1 ? '' : 's'}</b><span class="small mut">${done} tried</span>
    <div class="row"><button class="btn ghost" id="shuf" ${list.length ? '' : 'disabled'}>Shuffle &amp; start</button><button class="btn" id="go" ${list.length ? '' : 'disabled'}>Start in order</button></div></div>
  <div class="card white"><div class="list">${list.slice(0, 200).map((q, i) => {
    const me = S.state.q[q.id] || {}; const d = docById(q.doc);
    return `<div class="li"><span class="dot" style="background:var(--p${q.paper})"></span>
      <div class="grow"><a class="t" href="#" data-i="${i}">${esc(q.label || q.no || 'Question')}</a> <span class="badge soft">${KIND[q.kind] || 'Q'}</span>${q.marks ? ` <span class="tiny mut">${q.marks} marks</span>` : ''}
      <div class="tiny mut">${esc(d?.title || '')}${d?.attempt ? ' · ' + esc(d.attempt) : ''}${q.text ? ' · ' + esc(q.text.slice(0, 90)) + '…' : ''}</div></div>
      ${me.star ? `<span title="Important">${me.star > 1 ? '⭐⭐' : '⭐'}</span>` : ''}
      ${me.r ? `<span class="badge ${me.r === 'got' ? 'ok' : me.r === 'part' ? 'warn' : ''}">${me.r === 'got' ? 'Got it' : me.r === 'part' ? 'Partly' : 'Missed'}</span>` : ''}</div>`;
  }).join('')}${list.length > 200 ? `<p class="small mut">Showing the first 200. Narrow the filters to see more.</p>` : ''}${!list.length ? '<div class="empty">No questions match these filters.</div>' : ''}</div></div>`;
  view.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { F[b.dataset.f] = b.dataset.v; if (b.dataset.f === 'paper') F.node = ''; filters(view, all); });
  view.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { F[b.dataset.t] = !F[b.dataset.t]; filters(view, all); });
  view.querySelector('#ch')?.addEventListener('change', e => { F.node = e.target.value; filters(view, all); });
  view.querySelector('#clrnode')?.addEventListener('click', () => { F.node = ''; filters(view, all); });
  view.querySelector('#go').onclick = () => session(view, list, 0, 'Practice');
  view.querySelector('#shuf').onclick = () => session(view, [...list].sort(() => Math.random() - 0.5), 0, 'Practice');
  view.querySelectorAll('[data-i]').forEach(a => a.onclick = e => { e.preventDefault(); session(view, list, +a.dataset.i, 'Practice'); });
}

function chaptersFor(pno) {
  const p = (S.content.syllabus?.papers || []).find(x => String(x.no) === String(pno)); if (!p) return [];
  const out = []; const w = n => { if (/\.c[^.]+$/.test(n.id)) out.push(n); else (n.kids || []).forEach(w); }; w(p); return out;
}

/* ---------- show one question ---------- */
export async function drawQuestion(host, q, { showAnswer = false, onRate, examMode = false } = {}) {
  const d = docById(q.doc), me = S.state.q[q.id] || {};
  const ad = q.a?.doc ? docById(q.a.doc) : d;
  host.innerHTML = `
  <div class="qcard">
    <div class="qhead"><div><b>${esc(q.label || q.no || 'Question')}</b> <span class="badge soft">${KIND[q.kind] || 'Q'}</span>${q.marks ? ` <span class="small mut">${q.marks} marks</span>` : ''}
      <div class="src">${esc(d?.title || '')}${d?.attempt ? ' · ' + esc(d.attempt) : ''} · page ${q.q?.[0]?.p || ''} · <a href="#reader/${q.doc}/${q.q?.[0]?.p || 1}/${encodeURIComponent(q.path || '')}">View original page</a>
      ${q.node ? ` · ${esc(nodeOf(q.node)?.title || '')}` : ''}</div></div>
      <div class="row">${q.verified ? '<span class="badge ok" title="Checked by your mentor">Checked</span>' : '<span class="badge soft" title="Split automatically. If anything looks cut off, use View original page">Auto-split</span>'}
        <button class="star ${me.star ? 'on' : ''}" id="star" title="Important (tap twice = very important)" ${readOnly() ? 'disabled' : ''}>${me.star > 1 ? '★★' : '★'}</button></div></div>
    <div class="qbody" id="qimg"><div class="loading"><span class="spin"></span></div></div>
    ${q.kind === 'mcq' && q.opts && q.key && !examMode ? `<div style="padding:12px 16px;display:grid;gap:8px" id="opts">${Object.entries(q.opts).map(([k, v]) => `<button class="opt" data-o="${k}"><b>${k}</b><span>${esc(v)}</span></button>`).join('')}</div>` : ''}
    <div id="ans">${showAnswer ? '' : examMode ? '' : `<div style="padding:12px 16px"><button class="btn" id="show">Show ICAI answer</button></div>`}</div>
  </div>
  <div class="row noprint" style="margin-top:10px;justify-content:space-between">
    <div class="row" id="rate"></div>
    ${readOnly() ? '' : `<button class="btn sm ghost" id="rep">${icon('flag')} Report error</button>`}
  </div>`;
  const W = Math.min(host.clientWidth - 30, 860);
  try { await renderRegions(await openDoc(d, q.path), q.q || [], host.querySelector('#qimg'), W); }
  catch (e) { host.querySelector('#qimg').innerHTML = `<p class="err">${e.message === 'NOARCHIVE' ? 'This document has no saved copy yet.' : esc(e.message)}</p>`; }
  const showA = async () => {
    const box = host.querySelector('#ans');
    if (!q.a?.regions?.length) { box.innerHTML = `<div class="abody" style="padding:14px 16px"><b>ICAI answer</b><p class="small">The answer for this one wasn't found automatically. <a href="#reader/${q.a?.doc || q.doc}">Open the answer document</a>.</p></div>`; rate(); return; }
    box.innerHTML = `<div class="abody"><div style="padding:10px 16px"><b>ICAI answer</b> <span class="src">· ${esc(ad?.title || '')} · page ${q.a.regions[0].p} · <a href="#reader/${ad?.id}/${q.a.regions[0].p}">View original page</a></span></div><div class="qbody" id="aimg"><div class="loading"><span class="spin"></span></div></div></div>`;
    try { await renderRegions(await openDoc(ad, q.a.path), q.a.regions, box.querySelector('#aimg'), W); }
    catch (e) { box.querySelector('#aimg').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
    rate();
  };
  const rate = () => {
    if (readOnly() || examMode) return;
    const r = host.querySelector('#rate'); const cur = (S.state.q[q.id] || {}).r;
    r.innerHTML = `<span class="small mut">How did you do?</span>${[['got', 'Got it', 'ok'], ['part', 'Partly', 'warn'], ['miss', 'Missed', 'danger']].map(([k, l, c]) =>
      `<button class="btn sm ${cur === k ? c : 'ghost'}" data-r="${k}">${l}</button>`).join('')}`;
    r.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
      commit(st => { const o = st.q[q.id] || {}; st.q[q.id] = { ...o, r: b.dataset.r, tries: (o.tries || 0) + 1, last: now(), t: now() }; }, { silent: true });
      rate(); onRate?.(b.dataset.r);
    });
  };
  host.querySelector('#show')?.addEventListener('click', showA);
  if (showAnswer) showA();
  host.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
    const right = b.dataset.o === q.key;
    host.querySelectorAll('[data-o]').forEach(x => { x.disabled = true; if (x.dataset.o === q.key) x.classList.add('right'); });
    if (!right) b.classList.add('wrong');
    if (!readOnly()) commit(st => { const o = st.q[q.id] || {}; st.q[q.id] = { ...o, r: right ? 'got' : 'miss', tries: (o.tries || 0) + 1, last: now(), t: now() }; }, { silent: true });
    showA();
  });
  host.querySelector('#star')?.addEventListener('click', () => {
    commit(st => { const o = st.q[q.id] || {}; st.q[q.id] = { ...o, star: ((o.star || 0) + 1) % 3, t: now() }; }, { silent: true });
    const s = S.state.q[q.id].star; const b = host.querySelector('#star'); b.className = 'star' + (s ? ' on' : ''); b.textContent = s > 1 ? '★★' : '★';
    toast(s === 2 ? 'Very important: goes in the last-day pack' : s === 1 ? 'Marked important' : 'Unmarked');
  });
  host.querySelector('#rep')?.addEventListener('click', () => reportError(q));
}

export function reportError(q) {
  const m = modal(`<h3>Report a problem with this question</h3>
    <div class="chips" id="rk">${['Question cut off', 'Wrong answer shown', 'Wrong chapter', 'MCQ key wrong', 'Other'].map((x, i) => `<button class="chip ${i ? '' : 'on'}" data-k="${x}">${x}</button>`).join('')}</div>
    <label for="rt">What's wrong? (optional)</label><textarea id="rt"></textarea>
    <div class="row-end"><button class="btn ghost" data-close>Cancel</button><button class="btn" id="rs">Send</button></div>`);
  let kind = 'Question cut off';
  m.el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { kind = b.dataset.k; m.el.querySelectorAll('[data-k]').forEach(x => x.classList.toggle('on', x === b)); });
  m.el.querySelector('#rs').onclick = async () => {
    const d = docById(q.doc);
    try {
      await gh.issue(`Content check: ${kind} – ${q.label || q.id}`, `**Question:** ${q.id}\n**Document:** ${d?.title || q.doc}\n**Page:** ${q.q?.[0]?.p}\n**Reported by:** ${login()}\n\n${m.el.querySelector('#rt').value}`, ['content-error']);
      commit(st => { const o = st.q[q.id] || {}; st.q[q.id] = { ...o, flagged: true, t: now() }; }, { silent: true });
      toast('Thanks, sent to your mentor.'); m.close();
    } catch (e) { toast('Could not send: ' + e.message, { bad: true }); }
  };
}

/* ---------- session: one at a time ---------- */
function session(view, list, i, title) {
  const draw = () => {
    const q = list[i];
    view.innerHTML = `<div class="spread noprint" style="margin-bottom:10px"><button class="btn ghost" id="back">← All questions</button>
      <b class="num">${title} · ${i + 1} of ${list.length}</b>
      <div class="row"><button class="btn ghost" id="prev" ${i ? '' : 'disabled'}>‹ Previous</button><button class="btn" id="next">${i < list.length - 1 ? 'Next ›' : 'Finish'}</button></div></div>
      <div id="qh"></div>`;
    drawQuestion(view.querySelector('#qh'), q);
    view.querySelector('#back').onclick = () => filters(view, questions());
    view.querySelector('#prev').onclick = () => { i--; draw(); };
    view.querySelector('#next').onclick = () => { if (i < list.length - 1) { i++; draw(); window.scrollTo(0, 0); } else summary(); };
  };
  const summary = () => {
    const r = list.map(q => S.state.q[q.id]?.r);
    view.innerHTML = `<div class="card center"><h2>Session done</h2><p>Got it: <b>${r.filter(x => x === 'got').length}</b> · Partly: <b>${r.filter(x => x === 'part').length}</b> · Missed: <b>${r.filter(x => x === 'miss').length}</b> · Skipped: <b>${r.filter(x => !x).length}</b></p>
      <p class="mut small">Missed and partly-right questions come back in Revision.</p><div class="row"><a class="btn" href="#practice">More practice</a><a class="btn ghost" href="#revision">Revision</a></div></div>`;
  };
  const onKey = e => { if (e.target.closest('input,textarea')) return; if (e.key === 'ArrowRight') view.querySelector('#next')?.click(); if (e.key === 'ArrowLeft') view.querySelector('#prev')?.click(); };
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', () => document.removeEventListener('keydown', onKey), { once: true });
  draw();
}

/* ---------- MCQ quiz ---------- */
function quizSetup(view, all) {
  const mcq = all.filter(q => q.kind === 'mcq' && q.key && q.opts);
  const papers = papersFor();
  const st = { paper: 'all', n: 15, min: 30, src: 'all' };
  const draw = () => {
    const pool = mcq.filter(q => (st.paper === 'all' || String(q.paper) === st.paper) && (st.src === 'all' || typeOf(q) === st.src));
    const hist = Object.values(S.state.quizzes).filter(x => !x.del).sort((a, b) => b.at - a.at).slice(0, 8);
    view.innerHTML = `<div class="grid g2"><div class="card white"><h3>MCQ quiz</h3><p class="small mut">Only ICAI MCQs that came with an ICAI answer key. You see the ICAI answer page after each pick.</p>
      <label>Paper</label><div class="chips">${[['all', 'All'], ...papers.map(p => [String(p.no), 'Paper ' + p.no])].map(([k, l]) => `<button class="chip ${st.paper === k ? 'on' : ''}" data-p="${k}">${l}</button>`).join('')}</div>
      <label>Source</label><div class="chips">${[['all', 'All'], ...Object.entries(SRC)].map(([k, l]) => `<button class="chip ${st.src === k ? 'on' : ''}" data-s="${k}">${l}</button>`).join('')}</div>
      <label>Questions</label><div class="seg">${[10, 15, 30].map(n => `<button class="${st.n === n ? 'on' : ''}" data-n="${n}">${n}</button>`).join('')}</div>
      <label>Time</label><div class="seg">${[0, 15, 30, 45].map(n => `<button class="${st.min === n ? 'on' : ''}" data-m="${n}">${n ? n + ' min' : 'No timer'}</button>`).join('')}</div>
      <div class="row-end"><span class="small mut">${pool.length} MCQs available</span><button class="btn" id="go" ${pool.length ? '' : 'disabled'}>Start quiz</button></div></div>
      <div class="card"><h3>Recent scores</h3>${hist.length ? hist.map(h => `<div class="prow"><span>Paper ${h.paper === 'all' ? 'mix' : h.paper} · ${new Date(h.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span><div class="meter"><span style="width:${Math.round(h.score * 100 / h.total)}%"></span></div><span class="n num">${h.score}/${h.total}</span></div>`).join('') : '<p class="small mut">No quizzes yet.</p>'}</div></div>`;
    view.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { st.paper = b.dataset.p; draw(); });
    view.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { st.src = b.dataset.s; draw(); });
    view.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { st.n = +b.dataset.n; draw(); });
    view.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { st.min = +b.dataset.m; draw(); });
    view.querySelector('#go').onclick = () => {
      const fresh = pool.filter(q => !S.state.q[q.id]?.r), rest = pool.filter(q => S.state.q[q.id]?.r);
      const shuffle = a => a.sort(() => Math.random() - 0.5);
      runQuiz(view, [...shuffle(fresh), ...shuffle(rest)].slice(0, st.n), st);
    };
  };
  draw();
}
function runQuiz(view, list, st) {
  let i = 0, score = 0; const t0 = Date.now(); let timer;
  const answers = {};
  const draw = () => {
    const q = list[i];
    view.innerHTML = `<div class="spread" style="margin-bottom:10px"><b>Question ${i + 1} of ${list.length}</b><span class="timer" id="tm"></span><span class="small">Score: <b class="num">${score}</b></span></div>
      <div id="qh"></div><div class="row-end"><button class="btn" id="nx">${i < list.length - 1 ? 'Next ›' : 'See result'}</button></div>`;
    drawQuestion(view.querySelector('#qh'), q, {});
    view.querySelector('#qh').addEventListener('click', e => {
      const o = e.target.closest('[data-o]'); if (!o || answers[q.id]) return;
      answers[q.id] = o.dataset.o; if (o.dataset.o === q.key) score++;
    }, true);
    view.querySelector('#nx').onclick = () => { if (i < list.length - 1) { i++; draw(); window.scrollTo(0, 0); } else end(); };
    tick();
  };
  const tick = () => {
    const el = view.querySelector('#tm'); if (!el) return;
    if (!st.min) { el.textContent = ''; return; }
    const left = st.min * 60 - Math.floor((Date.now() - t0) / 1000);
    if (left <= 0) { end(true); return; }
    el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  };
  timer = setInterval(tick, 1000);
  const end = (timeUp) => {
    clearInterval(timer);
    if (!readOnly()) commit(s => { s.quizzes[uid('z')] = { at: Date.now(), paper: st.paper, score, total: list.length, items: list.map(q => [q.id, answers[q.id] || '']), t: now() }; }, { silent: true });
    view.innerHTML = `<div class="card center"><h2>${timeUp ? "Time's up! " : ''}You scored ${score} / ${list.length}</h2>
      <div class="meter" style="margin:12px 0"><span style="width:${Math.round(score * 100 / list.length)}%"></span></div>
      <div class="list">${list.map((q, k) => `<div class="li"><span class="badge ${answers[q.id] === q.key ? 'ok' : ''}">${answers[q.id] === q.key ? '✓' : answers[q.id] ? '✕' : '–'}</span><span class="grow small">${k + 1}. ${esc(q.label || '')} · ${esc((q.text || '').slice(0, 80))}</span><span class="small">yours: ${answers[q.id] || '–'} · ICAI: ${q.key}</span></div>`).join('')}</div>
      <div class="row-end"><a class="btn ghost" href="#practice">Practice</a><button class="btn" id="again">New quiz</button></div></div>`;
    view.querySelector('#again').onclick = () => quizSetup(view, questions());
  };
  window.addEventListener('hashchange', () => clearInterval(timer), { once: true });
  draw();
}

/* ---------- question paper builder ---------- */
function paperSetup(view, all) {
  const papers = papersFor();
  const st = { paper: String(papers[0]?.no || 1), chapters: new Set(), marks: 50, min: 90, prefer: 'fresh', srcs: new Set(['rtp', 'mtp', 'pyq', 'sm']) };
  const draw = () => {
    const chs = chaptersFor(st.paper);
    view.innerHTML = `<div class="card white center" style="max-width:760px"><h3>Build a question paper</h3>
      <p class="small mut">Picks only ICAI questions for the chapters you choose. Write your answers on paper, then compare with ICAI's answers at the end.</p>
      <label>Paper</label><div class="chips">${papers.map(p => `<button class="chip ${st.paper === String(p.no) ? 'on' : ''}" data-p="${p.no}">Paper ${p.no}</button>`).join('')}</div>
      <label>Chapters <button class="btn sm ghost" id="allch" style="margin-left:6px">${st.chapters.size ? 'Clear' : 'Select all'}</button></label>
      <div class="chips">${chs.map(c => `<button class="chip ${st.chapters.has(c.id) ? 'on' : ''}" data-c="${c.id}">${esc(c.title.replace(/^Chapter /, 'Ch ').slice(0, 48))}</button>`).join('')}</div>
      <label>Size</label><div class="seg">${[[25, 45], [50, 90], [100, 180]].map(([mk, mn]) => `<button class="${st.marks === mk ? 'on' : ''}" data-mk="${mk}" data-mn="${mn}">${mk} marks · ${mn >= 60 ? mn / 60 + ' h' : mn + ' m'}</button>`).join('')}</div>
      <label>Sources</label><div class="chips">${Object.entries(SRC).filter(([k]) => k !== 'other').map(([k, l]) => `<button class="chip ${st.srcs.has(k) ? 'on' : ''}" data-s="${k}">${l}</button>`).join('')}</div>
      <label>Prefer</label><div class="seg">${[['fresh', 'Not tried yet'], ['miss', 'Missed before'], ['star', 'Important ⭐']].map(([k, l]) => `<button class="${st.prefer === k ? 'on' : ''}" data-pr="${k}">${l}</button>`).join('')}</div>
      <div class="row-end"><span class="small mut" id="cnt"></span><button class="btn" id="mk">Create paper</button></div></div>`;
    const pool = () => {
      const leaves = new Set([...st.chapters].flatMap(leavesOf));
      return all.filter(q => String(q.paper) === st.paper && q.kind !== 'illus' && st.srcs.has(typeOf(q)) && (!st.chapters.size || (q.node && [...st.chapters].some(c => q.node === c || q.node.startsWith(c + '.') || leaves.has(q.node)))));
    };
    view.querySelector('#cnt').textContent = `${pool().length} matching questions${st.chapters.size ? '' : ' (questions without a chapter tag are included only when no chapter is picked)'}`;
    view.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { st.paper = b.dataset.p; st.chapters.clear(); draw(); });
    view.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { st.chapters.has(b.dataset.c) ? st.chapters.delete(b.dataset.c) : st.chapters.add(b.dataset.c); draw(); });
    view.querySelector('#allch').onclick = () => { if (st.chapters.size) st.chapters.clear(); else chs.forEach(c => st.chapters.add(c.id)); draw(); };
    view.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => { st.marks = +b.dataset.mk; st.min = +b.dataset.mn; draw(); });
    view.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { st.srcs.has(b.dataset.s) ? st.srcs.delete(b.dataset.s) : st.srcs.add(b.dataset.s); draw(); });
    view.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => { st.prefer = b.dataset.pr; draw(); });
    view.querySelector('#mk').onclick = () => {
      const p = pool(); if (!p.length) { toast('No questions match. Pick more chapters or sources.'); return; }
      const score = q => { const m = S.state.q[q.id] || {}; return st.prefer === 'fresh' ? (m.r ? 0 : 2) : st.prefer === 'miss' ? (m.r === 'miss' ? 3 : m.r === 'part' ? 2 : 0) : (m.star || 0); };
      const sorted = p.map(q => [q, score(q) + Math.random()]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
      const picked = []; let sum = 0;
      for (const q of sorted) { if (sum >= st.marks) break; const mk = q.marks || (q.kind === 'mcq' ? 2 : 5); if (sum + mk > st.marks + 3 && picked.length) continue; picked.push(q); sum += mk; }
      exam(view, picked, st, sum);
    };
  };
  draw();
}
function exam(view, list, st, sum) {
  const t0 = Date.now(); let timer;
  view.innerHTML = `<div class="spread noprint" style="position:sticky;top:60px;z-index:10;background:var(--bg);padding:8px 0"><b>Paper ${st.paper} · ${list.length} questions · about ${sum} marks</b>
    <span class="timer" id="tm"></span><div class="row"><button class="btn ghost" id="pr">${icon('print')} Print</button><button class="btn" id="fin">Finish &amp; see ICAI answers</button></div></div>
    <div id="qs" class="grid"></div>`;
  const qs = view.querySelector('#qs');
  (async () => { for (const [k, q] of list.entries()) { const h = document.createElement('div'); qs.append(h); await drawQuestion(h, q, { examMode: true }); h.querySelector('.qhead b').textContent = `Q${k + 1}. ` + (q.label || ''); } })();
  timer = setInterval(() => {
    const left = st.min * 60 - Math.floor((Date.now() - t0) / 1000); const el = view.querySelector('#tm'); if (!el) return clearInterval(timer);
    el.textContent = left > 0 ? `${Math.floor(left / 3600)}:${String(Math.floor(left / 60) % 60).padStart(2, '0')}:${String(left % 60).padStart(2, '0')} left` : "Time's up";
  }, 1000);
  view.querySelector('#pr').onclick = () => window.print();
  view.querySelector('#fin').onclick = async () => {
    if (!(await confirmBox('Finish the paper?', 'You will see each ICAI answer and rate yourself.', 'Finish'))) return;
    clearInterval(timer); qs.innerHTML = '';
    for (const [k, q] of list.entries()) { const h = document.createElement('div'); qs.append(h); await drawQuestion(h, q, { showAnswer: true }); h.querySelector('.qhead b').textContent = `Q${k + 1}. ` + (q.label || ''); }
    view.querySelector('#fin').remove();
  };
  window.addEventListener('hashchange', () => clearInterval(timer), { once: true });
}
