// Mentor view: each student's progress at a glance, open their screens read-only, content checks.
import { S, viewUser, merge, blank, progress, papersFor, streak } from '../store.js';
import { behind } from '../plan.js';
import { gh, repoCfg } from '../gh.js';
import { esc, dkey, addDays, ago } from '../util.js';
import { icon } from '../icons.js';
import { isMentor } from '../app.js';

export async function render(view, _p, { setTitle }) {
  setTitle('Mentor');
  if (!isMentor()) { view.innerHTML = '<div class="empty"><h3>Mentor view</h3><p>Add your GitHub name under "mentors" in config.json of the data repo.</p></div>'; return; }
  const students = (S.content.config?.students || []).filter(s => s !== S.me);
  const { owner, repo } = repoCfg();
  view.innerHTML = `<div class="spread" style="margin-bottom:12px"><p class="mut" style="margin:0">Read-only: you can look, not change their data.</p>
    <div class="row"><a class="btn ghost" href="#review">${icon('check')} Check questions</a><a class="btn ghost" href="https://github.com/${esc(owner)}/${esc(repo)}/issues" target="_blank" rel="noopener">${icon('feedback')} Feedback &amp; reports</a></div></div>
    <div class="grid g2" id="cards">${students.map(s => `<div class="card white" data-s="${esc(s)}"><div class="loading"><span class="spin"></span>${esc(s)}</div></div>`).join('') || '<div class="empty">No students listed in config.json yet.</div>'}</div>`;
  for (const s of students) {
    const card = view.querySelector(`[data-s="${CSS.escape(s)}"]`);
    try {
      const r = await gh.readJSON(`users/${s}/state.json`);
      const st = merge(blank(), r?.data || {});
      // compute with their data; synchronous so nothing else can run while it is swapped in
      const saved = S.state; let ps, late, sk, all;
      try { S.state = st; ps = papersFor().map(p => ({ p, v: progress(p.id) })); late = behind().length; sk = streak(); all = progress(); }
      finally { S.state = saved; }
      const quiz = Object.values(st.quizzes).filter(q => !q.del);
      const avg = quiz.length ? Math.round(quiz.reduce((a, q) => a + q.score * 100 / q.total, 0) / quiz.length) : null;
      const week = Array.from({ length: 7 }, (_, i) => st.days[addDays(dkey(), -i)]?.acts ? 1 : 0).reduce((a, b) => a + b, 0);
      const last = Math.max(0, ...Object.values(st.nodes).map(n => n.t || 0), ...Object.values(st.q).map(n => n.t || 0));
      card.innerHTML = `<div class="spread"><h3 style="margin:0">${esc(st.profile.name || s)} <span class="tiny mut">@${esc(s)}</span></h3><button class="btn sm" data-open="${esc(s)}">Open their view</button></div>
        <p class="small mut">${esc(st.profile.attempt || 'not set up')} · last active ${ago(last)} · ${week}/7 days this week · streak ${sk}</p>
        <div class="grid g3" style="margin:8px 0"><div><div class="tiny mut">Syllabus</div><b class="big" style="font-size:26px">${all}%</b></div><div><div class="tiny mut">Behind plan</div><b class="big" style="font-size:26px;color:${late ? 'var(--no)' : 'inherit'}">${late}</b></div><div><div class="tiny mut">Quiz average</div><b class="big" style="font-size:26px">${avg == null ? '–' : avg + '%'}</b></div></div>
        ${ps.map(({ p, v }) => `<div class="prow"><span>${p.no} ${esc(p.short)}</span><div class="meter"><span style="width:${v}%;background:var(--p${p.no})"></span></div><span class="n num">${v}%</span></div>`).join('')}`;
      card.querySelector('[data-open]').onclick = async () => { await viewUser(s); location.hash = 'today'; };
    } catch (e) { card.innerHTML = `<b>${esc(s)}</b><p class="err">${esc(e.message)}</p>`; }
  }
}
