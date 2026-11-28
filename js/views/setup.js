// Quick start wizard (first open): attempt, groups, exam dates, study time, rough level per paper.
import { S, commit, leavesOf, weight, papersFor } from '../store.js';
import { esc, dkey, now, toast } from '../util.js';
import { makePlan, applyPlan } from '../plan.js';

const LEVELS = [['0', '0'], ['0.25', '¼'], ['0.5', '½'], ['0.75', '¾'], ['1', 'All']];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export async function render(view, _p, { setTitle }) {
  setTitle('Quick start');
  const p = S.state.profile;
  const y = new Date().getFullYear();
  const w = {
    step: 0, month: p.attempt?.split(' ')[0] || 'May', year: +(p.attempt?.split(' ')[1] || (new Date().getMonth() > 4 ? y + 1 : y)),
    groups: p.groups || [1, 2], exam: { ...(p.exam || {}) }, hoursWd: p.hoursWd ?? 4, hoursWe: p.hoursWe ?? 6, offDays: p.offDays || [],
    level: {}, name: p.name || '',
  };
  const papers = () => (S.content.syllabus?.papers || []).filter(x => w.groups.includes(x.group));
  const draw = () => {
    const steps = [stepAttempt, stepDates, stepTime, stepLevel];
    view.innerHTML = `<div class="center"><div class="wizbar"><span style="width:${(w.step + 1) * 25}%"></span></div>
      <p class="small mut" style="margin:0 0 6px">Step ${w.step + 1} of 4</p>${steps[w.step]()}
      <div class="row-end">${w.step ? '<button class="btn ghost" id="back">Back</button>' : ''}<button class="btn" id="next">${w.step === 3 ? 'Finish and make my plan' : 'Next'}</button></div></div>`;
    view.querySelector('#back')?.addEventListener('click', () => { read(); w.step--; draw(); });
    view.querySelector('#next').onclick = () => { read(); if (w.step < 3) { w.step++; draw(); } else finish(); };
    view.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { read(); w.groups = JSON.parse(b.dataset.g); draw(); });
    view.querySelectorAll('[data-lv]').forEach(b => b.onclick = () => { w.level[b.dataset.p] = b.dataset.lv; draw(); });
    view.querySelectorAll('[data-off]').forEach(b => b.onclick = () => { read(); const d = +b.dataset.off; w.offDays = w.offDays.includes(d) ? w.offDays.filter(x => x !== d) : [...w.offDays, d]; draw(); });
  };
  const read = () => {
    const v = id => view.querySelector('#' + id)?.value;
    if (view.querySelector('#mon')) { w.month = v('mon'); w.year = +v('yr'); w.name = v('nm') || ''; }
    if (view.querySelector('#e1') || view.querySelector('#e2')) { if (v('e1') !== undefined) w.exam[1] = v('e1'); if (v('e2') !== undefined) w.exam[2] = v('e2'); }
    if (view.querySelector('#hwd')) { w.hoursWd = +v('hwd'); w.hoursWe = +v('hwe'); }
  };
  const gsel = (g, l) => `<button class="chip ${JSON.stringify(w.groups) === JSON.stringify(g) ? 'on' : ''}" data-g='${JSON.stringify(g)}'>${l}</button>`;
  const stepAttempt = () => `<h1>Hi! Let's set up your study desk</h1>
    <p class="mut">Three quick questions and a rough idea of where you are. You can change all of it later.</p>
    <label for="nm">Your first name (optional)</label><input id="nm" value="${esc(w.name)}" placeholder="e.g. Riya">
    <label>Which attempt are you writing?</label>
    <div class="row"><select id="mon" style="max-width:180px">${['January', 'May', 'September'].map(m => `<option ${m === w.month ? 'selected' : ''}>${m}</option>`).join('')}</select>
      <select id="yr" style="max-width:120px">${[y, y + 1, y + 2].map(x => `<option ${x === w.year ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
    <label>Which groups?</label>
    <div class="chips">${gsel([1, 2], 'Both groups')}${gsel([1], 'Group I only')}${gsel([2], 'Group II only')}</div>`;
  const stepDates = () => `<h1>When do the exams start?</h1>
    <p class="mut">Use the first paper date of each group from the ICAI exam timetable. If it's not out yet, leave it blank: the plan uses the 1st of the month until you add it.</p>
    ${w.groups.includes(1) ? `<label for="e1">Group I first paper</label><input type="date" id="e1" value="${esc(w.exam[1] || '')}" min="${dkey()}">` : ''}
    ${w.groups.includes(2) ? `<label for="e2">Group II first paper</label><input type="date" id="e2" value="${esc(w.exam[2] || '')}" min="${dkey()}">` : ''}`;
  const stepTime = () => `<h1>How much can you study?</h1>
    <div class="grid g2"><div><label for="hwd">Hours on a weekday</label><input id="hwd" type="number" min="0" max="16" step="0.5" value="${w.hoursWd}"></div>
    <div><label for="hwe">Hours on Saturday / Sunday</label><input id="hwe" type="number" min="0" max="16" step="0.5" value="${w.hoursWe}"></div></div>
    <label>Days off (no study)</label><div class="chips">${DOW.map((d, i) => `<button class="chip ${w.offDays.includes(i) ? 'on' : ''}" data-off="${i}">${d}</button>`).join('')}</div>`;
  const stepLevel = () => `<h1>Roughly how far along are you?</h1>
    <p class="mut">Pick the closest for each paper. That share of chapters, in book order, is marked Done. Fix single chapters afterwards in Syllabus.</p>
    ${papers().map(x => `<div class="lvl"><b>Paper ${x.no}: ${esc(x.short)}</b><div class="seg">${LEVELS.map(([v, l]) =>
      `<button data-p="${x.id}" data-lv="${v}" class="${(w.level[x.id] || '0') === v ? 'on' : ''}" aria-label="${l} done">${l}</button>`).join('')}</div></div>`).join('')}`;

  const finish = () => {
    commit(st => {
      const t = now();
      st.profile = { ...st.profile, name: w.name, attempt: `${w.month} ${w.year}`, groups: w.groups, exam: w.exam, hoursWd: w.hoursWd, hoursWe: w.hoursWe, offDays: w.offDays, setupDone: true, t };
      for (const pid in w.level) {
        const f = +w.level[pid]; if (!f) continue;
        const ls = leavesOf(pid); const total = ls.reduce((a, l) => a + weight(l), 0); let acc = 0;
        for (const l of ls) { if (acc >= total * f - 0.01) break; acc += weight(l); if (!(st.nodes[l]?.s >= 2)) st.nodes[l] = { s: 2, t }; }
      }
      if (!Object.keys(st.reminders).length) st.reminders['r_daily'] = { time: '19:00', days: [0, 1, 2, 3, 4, 5, 6], kind: 'daily', on: true, t };
    });
    commit(st => applyPlan(makePlan(), st));
    toast('All set. Your plan is ready.');
    location.hash = 'today';
  };
  if (!S.content.syllabus) { view.innerHTML = '<div class="loading"><span class="spin"></span>Loading syllabus…</div>'; return; }
  draw();
}
export const keep = true;
