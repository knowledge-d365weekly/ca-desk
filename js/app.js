import { CONFIG } from './config.js';
import { $, $$, esc, toast, ago } from './util.js';
import { icon } from './icons.js';
import { getToken } from './gh.js';
import { S, loadLocal, pull, push, loadContent, loadQuestions, onChange, emit, readOnly, viewUser, undo, papersFor, progress } from './store.js';

const ROUTES = {
  connect: ['connect', 'Connect'], setup: ['setup', 'Quick start'], today: ['today', 'Today'],
  syllabus: ['syllabus', 'Syllabus'], library: ['library', 'Library'], reader: ['reader', 'Reader'],
  practice: ['practice', 'Practice'], plan: ['planview', 'Plan'], notes: ['notes', 'Notes'],
  revision: ['revision', 'Revision'], settings: ['settings', 'Settings'], mentor: ['mentor', 'Mentor'],
  flow: ['flow', 'Flow diagram'], review: ['review', 'Check questions'],
};
const NAV = [['today', 'Today'], ['syllabus', 'Syllabus'], ['library', 'Library'], ['practice', 'Practice'], ['plan', 'Plan'], ['notes', 'Notes'], ['revision', 'Revision']];
const TABS = [['today', 'Today'], ['syllabus', 'Syllabus'], ['practice', 'Practice'], ['notes', 'Notes'], ['more', 'More']];

let current = { name: null, mod: null, cleanup: null };
export const isMentor = () => (S.content.config?.mentors || []).includes(S.me);

function shell() {
  $('#app').innerHTML = `
  <div class="shell">
    <aside class="side">
      <div class="logo"><i>✓</i>${esc(CONFIG.appName)}</div>
      <nav class="nav" id="nav"></nav>
      <div class="papers nav" id="sidepapers"></div>
      <div class="foot" id="sidefoot"></div>
    </aside>
    <div class="main">
      <div id="viewing"></div>
      <header class="top">
        <h1 id="title">CA Desk</h1>
        <span id="actions" class="row"></span>
        <span class="sync" id="sync" title=""><i></i><span></span></span>
      </header>
      <main class="view" id="view"></main>
      <nav class="tabbar" id="tabbar"></nav>
    </div>
  </div>
  <button class="btn soft fab noprint" id="fbbtn" aria-label="Send feedback">${icon('feedback')} <span>Feedback</span></button>`;
  $('#fbbtn').onclick = () => import('./views/feedback.js').then(m => m.openFeedback(current.name));
  drawNav();
}

function drawNav() {
  if (!$('#nav')) return;
  const r = current.name;
  const extra = [...(isMentor() ? [['mentor', 'Mentor']] : []), ['settings', 'Settings']];
  $('#nav').innerHTML = [...NAV, ...extra].map(([k, l]) => `<a href="#${k}" class="${r === k ? 'on' : ''}">${icon(k)}${l}</a>`).join('');
  $('#sidepapers').innerHTML = `<div class="tiny mut" style="padding:0 11px 4px">Papers</div>` + papersFor().map(p =>
    `<a href="#syllabus/${p.id}"><span class="dot" style="background:var(--p${p.no})"></span><span style="flex:1">${p.no} ${esc(p.short)}</span><span class="tiny mut num">${progress(p.id)}%</span></a>`).join('');
  $('#tabbar').innerHTML = TABS.map(([k, l]) => `<a href="${k === 'more' ? '#' : '#' + k}" data-k="${k}" class="${r === k ? 'on' : ''}">${icon(k)}${l}</a>`).join('');
  $('#tabbar [data-k=more]').onclick = e => { e.preventDefault(); moreSheet(); };
  $('#sidefoot').innerHTML = S.me ? `Signed in as <b>${esc(S.me)}</b>` : '';
}

function moreSheet() {
  import('./util.js').then(({ modal }) => {
    const items = [['library', 'Library'], ['plan', 'Plan'], ['revision', 'Revision'], ...(isMentor() ? [['mentor', 'Mentor']] : []), ['settings', 'Settings']];
    const m = modal(`<div class="list">${items.map(([k, l]) => `<a class="li" href="#${k}" style="color:inherit;text-decoration:none">${icon(k)}<span class="grow">${l}</span>${icon('chev')}</a>`).join('')}
      <a class="li" href="#" id="mfb" style="color:inherit;text-decoration:none">${icon('feedback')}<span class="grow">Send feedback</span>${icon('chev')}</a></div>
      <div class="row-end"><button class="btn ghost" data-close>Close</button></div>`);
    m.el.querySelectorAll('a').forEach(a => a.addEventListener('click', () => m.close()));
    m.el.querySelector('#mfb').addEventListener('click', e => { e.preventDefault(); import('./views/feedback.js').then(f => f.openFeedback(current.name)); });
  });
}

function drawSync() {
  const el = $('#sync'); if (!el) return;
  const map = { idle: '', saving: 'Saving…', saved: 'Saved', offline: 'Offline · saved here', error: 'Not saved' };
  el.className = 'sync ' + S.sync;
  el.querySelector('span').textContent = map[S.sync] || '';
  el.title = S.syncMsg || (S.lastSync ? 'Last saved to GitHub ' + ago(S.lastSync) : '');
  if (S.sync === 'error' && S.syncMsg) el.onclick = () => toast(S.syncMsg, { bad: true, ms: 7000 }); else el.onclick = null;
}

function drawViewing() {
  const box = $('#viewing'); if (!box) return;
  box.innerHTML = readOnly() ? `<div class="viewing">Viewing <b>${esc(S.viewing)}</b>'s progress (read-only) <button class="btn sm ghost" id="backme">Back to mine</button></div>` : '';
  $('#backme')?.addEventListener('click', async () => { await viewUser(S.me); route(); });
}

export function setTitle(t, actionsHTML = '') {
  if (!$('#title')) return;
  $('#title').textContent = t; $('#actions').innerHTML = actionsHTML;
  document.title = `${t} · ${CONFIG.appName}`;
}

async function route() {
  const raw = location.hash.slice(1) || 'today';
  if (raw.startsWith('connect=')) { location.hash = 'connect/' + raw.slice(8); return; }
  let [name, ...params] = raw.split('/');
  if (!ROUTES[name]) name = 'today';
  if (!getToken() && name !== 'connect') { location.hash = 'connect'; return; }
  if (getToken() && !S.state.profile.setupDone && !readOnly() && S.content.syllabus && !['setup', 'connect', 'settings', 'mentor', 'review'].includes(name)) {
    // students start with the quick start; a mentor without a plan of their own lands on Mentor
    if (!isMentor()) { location.hash = 'setup'; return; }
    if (name === 'today') { location.hash = 'mentor'; return; }
  }
  current.cleanup?.();
  const [file, title] = ROUTES[name];
  const mod = await import(`./views/${file}.js`);
  current = { name, mod, cleanup: null, params };
  if (name === 'connect') { $('#app').innerHTML = '<main class="view" id="view"></main>'; }
  else if (!$('#nav')) shell();
  if (name !== 'connect') { drawNav(); drawSync(); drawViewing(); setTitle(title); }
  const view = $('#view');
  view.innerHTML = '';
  window.scrollTo(0, 0);
  try { current.cleanup = (await mod.render(view, params.map(decodeURIComponent), { setTitle, route })) || null; }
  catch (e) { console.error(e); view.innerHTML = `<div class="card"><h3>Something went wrong on this screen</h3><p class="mut">${esc(e.message)}</p><button class="btn" onclick="location.reload()">Reload</button></div>`; }
}

async function rerender(what) {
  if (what === 'sync') { drawSync(); return; }
  if (!current.mod) return;
  drawNav();
  if (current.mod.onState) { current.mod.onState(what); return; }
  if (current.mod.keep) return;
  const y = window.scrollY;
  current.cleanup?.();
  const view = $('#view'); if (!view) return;
  current.cleanup = (await current.mod.render(view, current.params || [], { setTitle, route, rerender: true })) || null;
  window.scrollTo(0, y);
}

async function start() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
  window.addEventListener('hashchange', route);
  onChange(rerender);
  window.addEventListener('online', () => { pull(); });
  window.addEventListener('offline', () => { S.sync = 'offline'; emit('sync'); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && S.dirty) push(); if (document.visibilityState === 'visible' && getToken() && !readOnly()) pull(); });
  setInterval(() => { if (document.visibilityState === 'visible' && getToken() && !readOnly()) pull(); }, 120000);
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.target.closest('input,textarea,[contenteditable]')) {
      const l = undo(); if (l) toast('Undone: ' + l);
    }
  });
  if (getToken()) {
    await loadLocal();
    applyTheme();
    if (!S.content.syllabus) { $('#app').innerHTML = '<div class="loading"><span class="spin"></span>Loading the syllabus from GitHub…</div>'; await loadContent(); }
    else loadContent();
    pull();
    loadQuestions().then(() => emit('content'));
  }
  route();
}
export function applyTheme() {
  const t = S.state.settings.theme || 'auto';
  try { localStorage.setItem('cad.theme', t); } catch { }
  document.documentElement.dataset.theme = t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
}
export const go = h => { location.hash = h; };
start();
