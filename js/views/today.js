// Home: countdown, today's targets, continue reading, paper progress, what's new.
import { S, commit, progress, papersFor, streak, bestStreak, docs, docById, nodeOf, setStatus, readOnly, questions } from '../store.js';
import { esc, dkey, daysBetween, fmtD, now, toast } from '../util.js';
import { icon } from '../icons.js';
import { examDates, itemsOn, itemDone, itemTitle, itemPaper, behind } from '../plan.js';

export async function render(view, _p, { setTitle }) {
  const p = S.state.profile;
  setTitle(p.name ? `Hi ${p.name}` : 'Today', `<a class="btn sm ghost" href="#plan">${icon('plan')} Plan</a>`);
  const t = dkey();
  const ex = examDates();
  const first = Object.entries(ex).sort((a, b) => a[1].localeCompare(b[1]))[0];
  const left = first ? daysBetween(t, first[1]) : null;
  const today = itemsOn(t);
  const late = behind();
  const lastRead = S.state.read.last?.doc ? docById(S.state.read.last.doc) : null;
  const seen = S.state.seen?.catalog || 0;
  const fresh = docs().filter(d => d.versions?.length && (d.versions.at(-1).found || 0) > seen && seen).slice(0, 5);
  const miss = Object.entries(S.state.q).filter(([, v]) => v.r === 'miss' || v.r === 'part').length;
  const qn = S.content.questions?.items?.length;
  view.innerHTML = `
  <div class="grid g3">
    <div class="card hero">
      <div class="small mut">${esc(p.attempt || '')} attempt</div>
      <div class="big num">${left != null ? left + (left === 1 ? ' day' : ' days') : '—'}</div>
      <div class="small mut">${Object.entries(ex).map(([g, d]) => `Group ${g === '1' ? 'I' : 'II'}: ${fmtD(d, { day: 'numeric', month: 'short', year: 'numeric' })}${p.exam?.[g] ? '' : ' (approx.)'}`).join(' · ')}</div>
    </div>
    <div class="card"><div class="small mut">Syllabus done</div><div class="big num">${progress()}%</div>
      <div class="meter" style="margin-top:10px"><span style="width:${progress()}%"></span></div></div>
    <div class="card"><div class="small mut">Study streak</div><div class="big num">${streak()} 🔥</div><div class="small mut">Best: ${bestStreak()} days</div></div>
  </div>
  <div class="grid g2" style="margin-top:14px">
    <div class="card white">
      <div class="spread"><h3 style="margin:0">Today's targets</h3><span class="small mut">${today.filter(itemDone).length} of ${today.length} done</span></div>
      <div class="list" id="tlist">${today.length ? today.map(it => `
        <div class="li">
          <button class="ck ${itemDone(it) ? 'y' : ''}" data-it="${it.id}" aria-label="Mark done" ${readOnly() ? 'disabled' : ''}>${itemDone(it) ? '✓' : ''}</button>
          <span class="dot" style="background:var(--p${itemPaper(it) || 1})"></span>
          <span class="grow">${esc(itemTitle(it))}${it.manual ? ' <span class="badge soft">mine</span>' : ''}</span>
          ${it.node && nodeOf(it.node)?.doc ? `<a class="btn sm ghost" href="#reader/${nodeOf(it.node).doc}">Read</a>` : ''}
        </div>`).join('') : `<div class="empty"><h3>Nothing planned for today</h3><p>Take a breather, or pick something in <a href="#syllabus">Syllabus</a>.</p></div>`}</div>
      ${late.length ? `<div class="card" style="margin-top:10px;background:var(--nobg);border-color:transparent"><div class="spread"><span><b>${late.length} earlier target${late.length > 1 ? 's' : ''} not done.</b> <span class="small mut">Re-plan to spread them over the coming days.</span></span><a class="btn sm" href="#plan/replan">Re-plan</a></div></div>` : ''}
    </div>
    <div class="grid" style="align-content:start">
      ${lastRead ? `<div class="card"><div class="spread"><span><b>Continue reading</b><br><span class="small mut">${esc(lastRead.title)} · page ${S.state.read.last.page || 1}</span></span>
        <a class="btn" href="#reader/${lastRead.id}/${S.state.read.last.page || 1}">Resume ${icon('chev')}</a></div></div>` : ''}
      <div class="card"><h3>Papers</h3>${papersFor().map(x => `<a class="prow" href="#syllabus/${x.id}"><b>${x.no} ${esc(x.short)}</b><div class="meter"><span style="width:${progress(x.id)}%;background:var(--p${x.no})"></span></div><span class="n num">${progress(x.id)}%</span></a>`).join('')}</div>
      <div class="card"><div class="spread"><span><b>Practice</b><br><span class="small mut">${qn ? `${qn} ICAI questions ready` : 'Question bank is built by the weekly ICAI job'}${miss ? ` · ${miss} to retry` : ''}</span></span>
        <a class="btn soft" href="#practice${miss ? '/retry' : ''}">${miss ? 'Retry missed' : 'Practise'}</a></div></div>
      ${fresh.length ? `<div class="card"><h3>New from ICAI</h3>${fresh.map(d => `<a class="prow" href="#reader/${d.id}" style="grid-template-columns:1fr auto"><span>${esc(d.title)}</span><span class="badge">New</span></a>`).join('')}</div>` : ''}
    </div>
  </div>`;
  view.querySelectorAll('[data-it]').forEach(b => b.onclick = () => {
    const it = S.state.plan.items[b.dataset.it]; if (!it) return;
    const done = itemDone({ ...it });
    if (it.kind === 'study' && it.node) {
      setStatus([it.node], done ? 1 : 2, done ? 'Marked not done' : 'Marked done');
      if (!done) toast(`Done: ${nodeOf(it.node)?.title || ''}`, { action: 'Undo', onAction: () => import('../store.js').then(m => m.undo()) });
    } else commit(st => { st.plan.items[b.dataset.it] = { ...it, done: !done, t: now() }; });
  });
}
