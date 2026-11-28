// Study plan maker: spreads the unfinished syllabus over the days left, keeping lines the student placed by hand.
import { S, leafStatus, weight, nodeOf, paperOf, papersFor, leavesOf } from './store.js';
import { dkey, addDays, parseD, daysBetween, uid, now } from './util.js';

export const DEF = { revDays: 21, mockDays: 6, bufferEvery: 7 };
export const planSettings = () => ({ ...DEF, ...(S.state.plan.settings || {}) });

export function examDates() {
  const p = S.state.profile, out = {};
  for (const g of p.groups || [1, 2]) out[g] = p.exam?.[g] || approxExam(p);
  return out;
}
function approxExam(p) {
  if (!p.attempt) return addDays(dkey(), 150);
  const [mon, yr] = p.attempt.split(' ');
  const m = { January: 0, May: 4, September: 8 }[mon] ?? 4;
  return dkey(new Date(+yr, m, 1));
}
export const firstExam = () => Object.values(examDates()).sort()[0];

const hoursOn = d => {
  const p = S.state.profile, wd = parseD(d).getDay();
  if ((p.offDays || []).includes(wd)) return 0;
  return wd === 0 || wd === 6 ? (p.hoursWe ?? 6) : (p.hoursWd ?? 4);
};

export const itemDone = it => it.done || (it.kind === 'study' && it.node && leafStatus(it.node) >= 2);
export const items = () => Object.entries(S.state.plan.items).filter(([, v]) => !v.del).map(([id, v]) => ({ id, ...v }));
export const itemsOn = d => items().filter(i => i.date === d).sort((a, b) => (a.ord || 0) - (b.ord || 0));
export function behind() {
  const t = dkey();
  return items().filter(i => i.date < t && !i.replanned && !itemDone(i));
}

// Build the auto plan from `from` (default today). Returns {add: [...], remove: [ids]}.
export function makePlan(from = dkey()) {
  const st = planSettings();
  const ex = examDates();
  const groups = Object.keys(ex).map(Number);
  const firstEx = Object.values(ex).sort()[0];
  const revStart = addDays(firstEx, -st.revDays);
  const keep = items().filter(i => i.manual || i.date < from || itemDone(i));
  const remove = items().filter(i => !i.manual && i.date >= from && !itemDone(i)).map(i => i.id);
  const add = [];
  const manualOn = d => keep.filter(i => i.date === d && i.manual);
  const planned = new Set(keep.filter(i => i.kind === 'study' && i.node).map(i => i.node));

  // remaining leaves in book order, per paper
  const papers = papersFor().filter(p => groups.includes(p.group));
  const queues = papers.map(p => ({ p: p.no, q: leavesOf(p.id).filter(l => leafStatus(l) < 2 && !planned.has(l)) }));
  queues.forEach(x => { x.total = x.q.reduce((a, l) => a + weight(l), 0); x.left = x.total; });
  const W = queues.reduce((a, x) => a + x.total, 0);

  // study days and special days
  const days = [];
  const span = Math.max(0, daysBetween(from, revStart));
  for (let i = 0; i < span; i++) days.push(addDays(from, i));
  const mockSet = new Set();
  if (span > 20) {
    const startMocks = Math.floor(span * 0.6);
    const gap = Math.max(1, Math.floor((span - startMocks) / Math.max(1, st.mockDays)));
    for (let k = 0; k < st.mockDays; k++) { const d = days[startMocks + k * gap]; if (d) mockSet.add(d); }
  }
  let mockPaper = 0;
  const study = [];
  days.forEach((d, i) => {
    if (hoursOn(d) === 0) return;
    if (mockSet.has(d)) {
      const p = papers[mockPaper++ % Math.max(1, papers.length)];
      add.push({ date: d, kind: 'mock', paper: p?.no, title: `Mock paper: Paper ${p?.no} (use an ICAI MTP or past paper)` });
      return;
    }
    if (st.bufferEvery && (i + 1) % st.bufferEvery === 0) { add.push({ date: d, kind: 'buffer', title: 'Catch-up day: finish anything pending' }); return; }
    study.push(d);
  });
  const H = study.reduce((a, d) => a + hoursOn(d), 0);
  const perHour = H ? W / H : 0;
  for (const d of study) {
    let cap = perHour * hoursOn(d) - manualOn(d).reduce((a, i) => a + (i.node ? weight(i.node) : perHour), 0);
    let used = 0, pick = 0;
    // choose the two papers with the most work left (relative), take leaves until the day is full
    const order = queues.filter(x => x.q.length).sort((a, b) => b.left / (b.total || 1) - a.left / (a.total || 1)).slice(0, 2);
    let guard = 0;
    while (cap - used > perHour * 0.25 && order.some(x => x.q.length) && guard++ < 40) {
      const x = order[pick++ % order.length];
      if (!x.q.length) continue;
      const leaf = x.q.shift(); const w = weight(leaf);
      x.left -= w; used += w;
      add.push({ date: d, kind: 'study', node: leaf, paper: x.p });
    }
  }
  // anything left over goes to the last study day so nothing is silently dropped
  const last = study[study.length - 1] || from;
  queues.forEach(x => x.q.forEach(leaf => add.push({ date: last, kind: 'study', node: leaf, paper: x.p, over: true })));

  // revision window, then exam days
  const revDays = [];
  for (let i = 0; i < st.revDays; i++) { const d = addDays(revStart, i); if (d >= from) revDays.push(d); }
  revDays.forEach((d, i) => {
    const p = papers[i % Math.max(1, papers.length)];
    const left = daysBetween(d, firstEx);
    const kind = left <= 1 ? 'Last-day revision' : left <= 7 ? 'Last-week revision' : 'Revision';
    add.push({ date: d, kind: 'revise', paper: p?.no, title: `${kind}: Paper ${p?.no} ${p?.short || ''}` });
  });
  for (const g of groups) add.push({ date: ex[g], kind: 'exam', title: `Group ${g === 1 ? 'I' : 'II'} exams begin` });
  return { add, remove, overflow: add.filter(a => a.over).length, from };
}

export function applyPlan(plan, st) {
  const t = now();
  plan.remove.forEach(id => { st.plan.items[id] = { ...st.plan.items[id], del: true, t }; });
  // past undone auto lines are marked replanned so "behind" restarts
  for (const [id, it] of Object.entries(st.plan.items)) if (!it.del && !it.manual && it.date < plan.from && !itemDone(it)) st.plan.items[id] = { ...it, replanned: true, t };
  plan.add.forEach((a, i) => { st.plan.items[uid('p')] = { ...a, ord: i, t }; });
  st.plan.settings = { ...planSettings(), madeOn: dkey(), t };
}

export function itemTitle(it) {
  if (it.title) return it.title;
  const n = nodeOf(it.node);
  return n ? n.title : 'Study';
}
export const itemPaper = it => it.paper || (it.node ? paperOf(it.node) : null);
