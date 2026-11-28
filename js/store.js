// App state: kept on the device (IndexedDB), saved to the private GitHub repo, merged entry by entry.
import { gh, login, GHError } from './gh.js';
import { dkey, now, debounce, addDays } from './util.js';

/* ---------- tiny IndexedDB key-value store ---------- */
let dbp;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open('cadesk', 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      if (!d.objectStoreNames.contains('pdf')) d.createObjectStore('pdf');
    };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbp;
}
export async function idb(store, key, val) {
  try {
    const d = await db();
    return await new Promise((res, rej) => {
      const tx = d.transaction(store, val === undefined ? 'readonly' : 'readwrite');
      const s = tx.objectStore(store);
      const r = val === undefined ? s.get(key) : (val === null ? s.delete(key) : s.put(val, key));
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  } catch { return undefined; }
}

/* ---------- state shape ---------- */
const MAPS = ['nodes', 'notes', 'links', 'hl', 'q', 'quizzes', 'reminders', 'flows', 'final', 'pushsubs'];
export const blank = () => ({
  v: 1, profile: { t: 0 }, settings: { theme: 'auto', compare: false, t: 0 }, seen: { t: 0 },
  nodes: {}, notes: {}, links: {}, hl: {}, q: {}, quizzes: {}, reminders: {}, flows: {}, final: {}, pushsubs: {},
  plan: { items: {}, settings: { t: 0 } }, read: { last: { t: 0 }, docs: {} }, days: {},
});

const newer = (a, b) => ((b?.t || 0) > (a?.t || 0) ? b : a);
function mergeMap(a = {}, b = {}) {
  const out = { ...a };
  for (const k in b) out[k] = newer(a[k], b[k]);
  return out;
}
export function merge(a, b) {
  if (!b) return a; if (!a) return b;
  const o = blank();
  for (const k of ['profile', 'settings', 'seen']) o[k] = newer(a[k], b[k]);
  for (const k of MAPS) o[k] = mergeMap(a[k], b[k]);
  o.plan = { items: mergeMap(a.plan?.items, b.plan?.items), settings: newer(a.plan?.settings, b.plan?.settings) };
  o.read = { last: newer(a.read?.last, b.read?.last), docs: mergeMap(a.read?.docs, b.read?.docs) };
  o.days = { ...(a.days || {}) };
  for (const k in b.days || {}) o.days[k] = { acts: Math.max(o.days[k]?.acts || 0, b.days[k].acts || 0) };
  return o;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- the store ---------- */
const subs = new Set();
export const S = {
  me: null,            // GitHub login of this device's user
  viewing: null,       // login whose data is shown (mentor can view a student)
  state: blank(),
  remoteSha: null,
  dirty: false,
  sync: 'idle',        // idle | saving | saved | offline | error
  syncMsg: '',
  lastSync: 0,
  content: { syllabus: null, catalog: null, questions: null, qfix: null, manual: null, config: null },
  idx: null,           // syllabus index
  undo: [],
};
export const onChange = fn => { subs.add(fn); return () => subs.delete(fn); };
export const emit = (what = 'state') => subs.forEach(f => f(what));

const statePath = l => `users/${l}/state.json`;
export const readOnly = () => S.viewing && S.viewing !== S.me;

export async function loadLocal() {
  S.me = login();
  S.viewing = S.me;
  const st = await idb('kv', 'state:' + S.me);
  if (st) S.state = merge(blank(), st);
  S.remoteSha = (await idb('kv', 'sha:' + S.me)) || null;
  S.dirty = !!(await idb('kv', 'dirty:' + S.me));
  for (const k of Object.keys(S.content)) {
    const c = await idb('kv', 'content:' + k);
    if (c) S.content[k] = c;
  }
  buildIndex();
}

async function persistLocal() {
  await idb('kv', 'state:' + S.me, S.state);
  await idb('kv', 'sha:' + S.me, S.remoteSha);
  await idb('kv', 'dirty:' + S.me, S.dirty);
}

function setSync(s, msg = '') { S.sync = s; S.syncMsg = msg; emit('sync'); }

export async function pull() {
  if (readOnly() || !S.me) return;
  if (!navigator.onLine) { setSync('offline'); return; }
  try {
    const r = await gh.readJSON(statePath(S.me));
    if (r) {
      const merged = merge(S.state, r.data);
      const changedLocal = !same(merged, S.state);
      S.state = merged; S.remoteSha = r.sha;
      if (!same(merged, r.data)) S.dirty = true;
      if (changedLocal) { buildIndex(); emit('state'); }
    } else { S.remoteSha = null; S.dirty = true; }
    await persistLocal();
    if (S.dirty) await push(); else { S.lastSync = now(); setSync('saved'); }
  } catch (e) { handleErr(e); }
}

let pushing = false;
export async function push(attempt = 0) {
  if (readOnly() || !S.me) return;
  if (!navigator.onLine) { setSync('offline'); return; }
  if (pushing) return; pushing = true;
  setSync('saving');
  try {
    const snapshot = JSON.parse(JSON.stringify(S.state));
    S.remoteSha = await gh.writeJSON(statePath(S.me), snapshot, S.remoteSha, `progress update (${S.me})`);
    if (same(snapshot, S.state)) S.dirty = false;
    S.lastSync = now();
    await persistLocal();
    setSync('saved');
  } catch (e) {
    pushing = false;
    if ((e.status === 409 || e.status === 422 || (e.status === 404 && S.remoteSha)) && attempt < 3) {
      // someone (other device) saved first: merge and retry
      const r = await gh.readJSON(statePath(S.me)).catch(() => null);
      if (r) { S.state = merge(S.state, r.data); S.remoteSha = r.sha; } else S.remoteSha = null;
      return push(attempt + 1);
    }
    handleErr(e);
  }
  pushing = false;
  if (S.dirty) schedulePush();
}
function handleErr(e) {
  if (!navigator.onLine || e instanceof TypeError) setSync('offline', 'Saved on this device; will upload when online');
  else if (e instanceof GHError && e.status === 401) setSync('error', 'GitHub connection expired. Reconnect in Settings.');
  else setSync('error', e.message || String(e));
}
const schedulePush = debounce(() => push(), 2500);

// Every change goes through here.
export function commit(mutator, { silent = false } = {}) {
  if (readOnly()) return;
  mutator(S.state);
  const d = dkey();
  S.state.days[d] = { acts: (S.state.days[d]?.acts || 0) + 1 };
  S.dirty = true;
  persistLocal();
  setSync('saving');
  schedulePush();
  if (!silent) emit('state');
}
export const stamp = o => ({ ...o, t: now() });

/* ---------- shared content (syllabus, catalog, questions) ---------- */
export async function loadContent() {
  if (!navigator.onLine) return;
  const files = { syllabus: 'content/syllabus.json', catalog: 'content/catalog.json', manual: 'content/manual.json', config: 'config.json', qfix: 'content/qfix.json' };
  await Promise.all(Object.entries(files).map(async ([k, p]) => {
    try {
      const r = await gh.readJSON(p);
      if (r) { S.content[k] = r.data; S.content[k + 'Sha'] = r.sha; await idb('kv', 'content:' + k, r.data); }
    } catch (e) { console.warn('content', p, e); }
  }));
  buildIndex();
  emit('content');
}
export async function loadQuestions(force = false) {
  if (S.content.questions && !force) return S.content.questions;
  if (navigator.onLine) {
    try {
      const r = await gh.readJSON('content/questions/all.json');
      S.content.questions = r ? r.data : { items: [] };
      await idb('kv', 'content:questions', S.content.questions);
    } catch (e) { console.warn(e); }
  }
  S.content.questions ||= { items: [] };
  return S.content.questions;
}

// Merge shared ICAI content with manual additions and mentor fixes
function allDocs() {
  const base = S.content.catalog?.docs || [];
  const man = Object.values(S.content.manual?.docs || {}).filter(d => !d.del);
  return [...base, ...man];
}
// older editions ICAI no longer lists stay reachable by id (for old highlights) but are not listed
export function docs() { return allDocs().filter(d => !d.superseded); }
export function docById(id) { return allDocs().find(d => d.id === id); }
export function questions() {
  const items = S.content.questions?.items || [];
  const fix = S.content.qfix?.items || {};
  const out = [];
  for (const q of items) {
    let f = fix[q.id];
    if (f?.hide) continue;
    // a fix made on an older version of the PDF keeps its chapter tag but not its page positions
    if (f && f.qpath && f.qpath !== q.path) { const { q: _q, a: _a, verified: _v, ...keepf } = f; f = keepf; }
    out.push(f ? { ...q, ...f, fixed: true } : q);
  }
  for (const id in fix) if (fix[id].manual && !fix[id].hide) out.push({ id, ...fix[id] });
  return out;
}

/* ---------- syllabus index ---------- */
export function buildIndex() {
  const syl = S.content.syllabus;
  if (!syl) { S.idx = null; return; }
  const byId = {}, leaves = [], order = {};
  let n = 0;
  const walk = (node, parent, paper, depth) => {
    byId[node.id] = { node, parent, paper, depth };
    order[node.id] = n++;
    if (!node.kids?.length) leaves.push(node.id);
    (node.kids || []).forEach(k => walk(k, node.id, paper, depth + 1));
  };
  syl.papers.forEach(p => walk(p, null, p.no, 0));
  S.idx = { byId, leaves, order };
  migrateLeaves();
}
// When a node gets children later (topics found in the PDF), pass its status down.
function migrateLeaves() {
  const st = S.state.nodes, { byId } = S.idx;
  for (const id in st) {
    const e = byId[id];
    if (e && e.node.kids?.length && st[id] && !st[id].moved) {
      const s = st[id].s;
      for (const leaf of leavesOf(id)) if (!st[leaf]) st[leaf] = { s, t: st[id].t };
      st[id] = { ...st[id], moved: true };
    }
  }
}
export const nodeOf = id => S.idx?.byId[id]?.node;
export const paperOf = id => S.idx?.byId[id]?.paper;
export function leavesOf(id) {
  const n = nodeOf(id); if (!n) return [];
  const out = []; const w = x => { if (!x.kids?.length) out.push(x.id); else x.kids.forEach(w); }; w(n); return out;
}
export function pathOf(id) {
  const out = []; let e = S.idx?.byId[id];
  while (e) { out.unshift(e.node); e = e.parent ? S.idx.byId[e.parent] : null; }
  return out;
}
export const leafStatus = id => S.state.nodes[id]?.s || 0;
export function statusOf(id) {
  const ls = leavesOf(id);
  if (!ls.length) return { s: 0, done: 0, total: 0, partial: false };
  let min = 9, done = 0, any = false;
  for (const l of ls) { const s = leafStatus(l); min = Math.min(min, s); if (s >= 2) done++; if (s > 0) any = true; }
  return { s: min, done, total: ls.length, partial: any && min < 2 && ls.length > 1, any };
}
// weight of a leaf = its pages if known, else 10
export function weight(id) { return nodeOf(id)?.pages || 10; }
export function progress(id) {
  const ls = id ? leavesOf(id) : S.idx?.leaves || [];
  let w = 0, d = 0;
  for (const l of ls) { const x = weight(l); w += x; if (leafStatus(l) >= 2) d += x; }
  return w ? Math.round(d * 100 / w) : 0;
}
export function papersFor() {
  const g = S.state.profile.groups || [1, 2];
  return (S.content.syllabus?.papers || []).filter(p => g.includes(p.group));
}

/* ---------- progress changes with undo ---------- */
export function setStatus(ids, s, label = 'Updated') {
  const leaves = [...new Set(ids.flatMap(leavesOf))];
  const prev = {};
  leaves.forEach(l => prev[l] = S.state.nodes[l] ? { ...S.state.nodes[l] } : null);
  S.undo.push({ label, prev }); if (S.undo.length > 30) S.undo.shift();
  commit(st => { const t = now(); leaves.forEach(l => st.nodes[l] = { s, t }); });
  return leaves.length;
}
export function undo() {
  const u = S.undo.pop(); if (!u) return null;
  commit(st => { const t = now(); for (const l in u.prev) st.nodes[l] = u.prev[l] ? { ...u.prev[l], t } : { s: 0, t }; });
  return u.label;
}

export function streak() {
  let d = dkey(), n = 0;
  if (!S.state.days[d]?.acts) d = addDays(d, -1);
  while (S.state.days[d]?.acts) { n++; d = addDays(d, -1); }
  return n;
}
export function bestStreak() {
  const ks = Object.keys(S.state.days).filter(k => S.state.days[k].acts).sort();
  let best = 0, run = 0, prev = null;
  for (const k of ks) { run = prev && addDays(prev, 1) === k ? run + 1 : 1; best = Math.max(best, run); prev = k; }
  return best;
}

/* ---------- mentor: view another user's data read-only ---------- */
export async function viewUser(l) {
  if (l === S.me) { S.viewing = S.me; const st = await idb('kv', 'state:' + S.me); S.state = merge(blank(), st || {}); emit('state'); return; }
  const r = await gh.readJSON(statePath(l));
  S.viewing = l;
  S.state = merge(blank(), r?.data || {});
  emit('state');
}
