// Plan: month calendar, day sheet, my own lines (never moved without asking), re-plan preview, reminders.
import { S, commit, readOnly, nodeOf, papersFor, leavesOf, leafStatus } from '../store.js';
import { esc, dkey, addDays, parseD, fmtD, modal, toast, now, uid, confirmBox, daysBetween } from '../util.js';
import { icon } from '../icons.js';
import { items, itemsOn, itemDone, itemTitle, itemPaper, makePlan, applyPlan, planSettings, examDates, behind } from '../plan.js';
import { setStatus } from '../store.js';

let month = null;
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export async function render(view, params, { setTitle }) {
  setTitle('Plan', readOnly() ? '' : `<button class="btn sm" id="rp">${icon('refresh')} Re-plan</button>`);
  document.querySelector('#rp')?.addEventListener('click', () => replan());
  const t = dkey();
  if (!month) month = t.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1), start = addDays(dkey(first), -first.getDay());
  const ex = examDates(); const exSet = new Set(Object.values(ex));
  const late = behind();
  const ps = planSettings();
  const all = items();
  const total = all.filter(i => i.kind === 'study').length, done = all.filter(i => i.kind === 'study' && itemDone(i)).length;
  view.innerHTML = `
  <div class="grid g3" style="margin-bottom:14px">
    <div class="card"><div class="small mut">Days to first exam</div><div class="big num">${Math.max(0, daysBetween(t, Object.values(ex).sort()[0]))}</div></div>
    <div class="card"><div class="small mut">Planned study lines done</div><div class="big num">${done}/${total}</div></div>
    <div class="card" style="${late.length ? 'background:var(--nobg)' : ''}"><div class="small mut">Behind</div><div class="big num">${late.length}</div><div class="small mut">${late.length ? 'Re-plan to spread them out' : 'On track'}</div></div>
  </div>
  <div class="card white">
    <div class="spread" style="margin-bottom:10px">
      <div class="row"><button class="btn sm ghost icon" id="pm" aria-label="Previous month">‹</button><h3 style="margin:0;min-width:150px;text-align:center">${first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h3><button class="btn sm ghost icon" id="nm" aria-label="Next month">›</button><button class="btn sm ghost" id="tm">Today</button></div>
      <span class="tiny mut">Lines with a dark outline are yours: re-plan never moves them.</span>
    </div>
    <div class="cal">${DOW.map(d => `<div class="dh">${d}</div>`).join('')}
      ${Array.from({ length: 42 }, (_, i) => {
        const d = addDays(start, i), its = itemsOn(d), inM = d.slice(0, 7) === month;
        return `<div class="day ${d === t ? 'today' : ''} ${d < t ? 'past' : ''} ${exSet.has(d) ? 'exam' : ''}" data-d="${d}" style="${inM ? '' : 'opacity:.4'}" tabindex="0" role="button" aria-label="${fmtD(d)}">
          <span class="dn">${parseD(d).getDate()}</span>
          ${its.slice(0, 4).map(it => `<span class="tag ${itemDone(it) ? 'done' : ''} ${it.manual ? 'man' : ''}" style="background:${tagColor(it)}">${esc(short(it))}</span>`).join('')}
          ${its.length > 4 ? `<span class="tiny mut">+${its.length - 4} more</span>` : ''}</div>`;
      }).join('')}
    </div>
  </div>
  <div class="grid g2" style="margin-top:14px">
    <div class="card"><h3>Plan settings</h3>
      <div class="grid g2">
        <div><label for="rv">Revision days before exams</label><input id="rv" type="number" min="0" max="60" value="${ps.revDays}" ${readOnly() ? 'disabled' : ''}></div>
        <div><label for="mk">Mock-paper days</label><input id="mk" type="number" min="0" max="20" value="${ps.mockDays}" ${readOnly() ? 'disabled' : ''}></div>
        <div><label for="bf">Catch-up day every</label><select id="bf" ${readOnly() ? 'disabled' : ''}>${[0, 5, 6, 7, 10, 14].map(n => `<option value="${n}" ${ps.bufferEvery === n ? 'selected' : ''}>${n ? n + ' days' : 'Never'}</option>`).join('')}</select></div>
        <div><label for="hw">Hours weekday / weekend</label><div class="row" style="flex-wrap:nowrap"><input id="hw" type="number" min="0" max="16" step="0.5" value="${S.state.profile.hoursWd ?? 4}" ${readOnly() ? 'disabled' : ''}><input id="he" type="number" min="0" max="16" step="0.5" value="${S.state.profile.hoursWe ?? 6}" ${readOnly() ? 'disabled' : ''}></div></div>
        ${(S.state.profile.groups || [1, 2]).map(g => `<div><label for="ex${g}">Group ${g === 1 ? 'I' : 'II'} first paper</label><input id="ex${g}" type="date" value="${esc(S.state.profile.exam?.[g] || '')}" ${readOnly() ? 'disabled' : ''}></div>`).join('')}
      </div>
      ${readOnly() ? '' : `<div class="row-end"><button class="btn soft" id="savePs">Save and re-plan</button></div>`}
    </div>
    <div class="card" id="rem"></div>
  </div>`;
  view.querySelector('#pm').onclick = () => { const d = new Date(y, m - 2, 1); month = dkey(d).slice(0, 7); render(view, [], { setTitle }); };
  view.querySelector('#nm').onclick = () => { const d = new Date(y, m, 1); month = dkey(d).slice(0, 7); render(view, [], { setTitle }); };
  view.querySelector('#tm').onclick = () => { month = t.slice(0, 7); render(view, [], { setTitle }); };
  view.querySelectorAll('[data-d]').forEach(c => { c.onclick = () => daySheet(c.dataset.d); c.onkeydown = e => { if (e.key === 'Enter') daySheet(c.dataset.d); }; });
  view.querySelector('#savePs')?.addEventListener('click', () => {
    const v = id => view.querySelector('#' + id).value;
    commit(st => {
      st.plan.settings = { ...planSettings(), revDays: +v('rv'), mockDays: +v('mk'), bufferEvery: +v('bf'), t: now() };
      const exam = { ...(st.profile.exam || {}) }; (st.profile.groups || [1, 2]).forEach(g => exam[g] = v('ex' + g));
      st.profile = { ...st.profile, hoursWd: +v('hw'), hoursWe: +v('he'), exam, t: now() };
    }, { silent: true });
    replan();
  });
  reminders(view.querySelector('#rem'));
  if (params[0] === 'replan') { history.replaceState(null, '', '#plan'); replan(); }
}
const short = it => it.kind === 'study' ? (nodeOf(it.node)?.title || '').replace(/^(Chapter|Unit) /, '') : it.title || '';
const tagColor = it => it.kind === 'exam' ? '#141b33' : it.kind === 'buffer' ? 'var(--mut)' : it.kind === 'mock' ? '#141b33' : `var(--p${itemPaper(it) || 1})`;

async function replan() {
  if (readOnly()) return;
  const p = makePlan();
  const man = items().filter(i => i.manual && i.date >= dkey()).length;
  const adds = p.add.filter(a => a.kind === 'study').length;
  const ok = await confirmBox('Re-plan from today?', `${p.remove.length} planned lines from today on will be replaced by ${p.add.length} new ones (${adds} study lines). Your ${man} own line(s) stay exactly where you put them.${p.overflow ? ` ${p.overflow} unit(s) don't fit before revision and are put on the last study day: consider more hours or fewer revision days.` : ''}`, 'Re-plan');
  if (!ok) return;
  commit(st => applyPlan(p, st));
  toast('Plan updated');
}

function daySheet(d) {
  const its = itemsOn(d);
  const papers = papersFor();
  const m = modal(`<h3>${fmtD(d, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
    <div class="list">${its.map(it => `<div class="li"><button class="ck ${itemDone(it) ? 'y' : ''}" data-done="${it.id}" ${readOnly() ? 'disabled' : ''}>${itemDone(it) ? '✓' : ''}</button>
      <span class="dot" style="background:${tagColor(it)}"></span><span class="grow">${esc(itemTitle(it))}${it.manual ? ' <span class="badge soft">mine</span>' : ''}</span>
      ${readOnly() || it.kind === 'exam' ? '' : `<input type="date" value="${d}" data-move="${it.id}" style="width:150px" aria-label="Move to date"><button class="btn sm ghost icon" data-del="${it.id}" aria-label="Remove">${icon('x')}</button>`}</div>`).join('') || '<p class="mut">Nothing planned.</p>'}</div>
    ${readOnly() ? '' : `<h4 style="margin-top:14px">Add my own line</h4>
    <div class="grid g2"><select id="an"><option value="">Something else (type below)</option>${papers.map(p => `<optgroup label="Paper ${p.no}">${leavesOf(p.id).filter(l => leafStatus(l) < 2).map(l => `<option value="${l}">${esc(nodeOf(l).title)}</option>`).join('')}</optgroup>`).join('')}</select>
      <input id="at" placeholder="e.g. Revise AS 2 notes, 2 hours"></div>
    <div class="row-end"><button class="btn ghost" data-close>Close</button><button class="btn" id="add">Add</button></div>`}`, { wide: true });
  m.el.querySelectorAll('[data-done]').forEach(b => b.onclick = () => {
    const it = S.state.plan.items[b.dataset.done]; const done = itemDone(it);
    if (it.kind === 'study' && it.node) setStatus([it.node], done ? 1 : 2, done ? 'Not done' : 'Done');
    else commit(st => { st.plan.items[b.dataset.done] = { ...it, done: !done, t: now() }; });
    m.close(); daySheet(d);
  });
  m.el.querySelectorAll('[data-move]').forEach(i => i.onchange = () => {
    if (!i.value) return;
    commit(st => { const it = st.plan.items[i.dataset.move]; st.plan.items[i.dataset.move] = { ...it, date: i.value, manual: true, t: now() }; });
    toast('Moved. It is now one of your own lines.'); m.close(); daySheet(d);
  });
  m.el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { commit(st => { st.plan.items[b.dataset.del] = { ...st.plan.items[b.dataset.del], del: true, t: now() }; }); m.close(); daySheet(d); });
  m.el.querySelector('#add')?.addEventListener('click', () => {
    const node = m.el.querySelector('#an').value, title = m.el.querySelector('#at').value.trim();
    if (!node && !title) return;
    commit(st => { st.plan.items[uid('p')] = { date: d, kind: node ? 'study' : 'custom', node: node || null, title: title || '', manual: true, ord: 99, t: now() }; });
    m.close(); daySheet(d);
  });
}

/* ---------- reminders + push ---------- */
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
function reminders(el) {
  const rs = Object.entries(S.state.reminders).filter(([, r]) => !r.del);
  const vapid = S.content.config?.vapidPublic;
  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  el.innerHTML = `<div class="spread"><h3 style="margin:0">${icon('bell')} Reminders</h3>${readOnly() ? '' : `<button class="btn sm soft" id="addr">${icon('plus')} Add</button>`}</div>
    <p class="tiny mut">Sent by a GitHub job on the hour (IST), can arrive a few minutes late. Office networks can block notifications; your phone will still get them.</p>
    ${rs.map(([id, r]) => `<div class="li"><b class="num" style="width:56px">${esc(r.time)}</b><span class="grow small">${r.kind === 'daily' ? "Today's targets" : r.kind === 'weekly' ? 'Weekly review' : r.kind === 'deadline' ? 'Exam countdown' : esc(r.text || 'Reminder')}<br><span class="tiny mut">${r.days.map(d => DAYS[d]).join(' ')}${r.text && r.kind !== 'custom' ? ' · ' + esc(r.text) : ''}</span></span>
      ${readOnly() ? '' : `<button class="btn sm ${r.on ? 'ok' : 'ghost'}" data-tg="${id}">${r.on ? 'On' : 'Off'}</button><button class="btn sm ghost icon" data-rd="${id}" aria-label="Delete">${icon('x')}</button>`}</div>`).join('') || '<p class="small mut">No reminders.</p>'}
    <hr><div class="spread"><span class="small">This device: <b>${perm === 'granted' && Object.keys(S.state.pushsubs).length ? 'notifications on' : perm === 'denied' ? 'blocked in browser settings' : perm === 'unsupported' ? 'not supported here' : 'not set up'}</b></span>
      ${!readOnly() && perm !== 'unsupported' && perm !== 'denied' ? `<button class="btn sm" id="pushon" ${vapid ? '' : 'disabled title="Add vapidPublic to config.json in the data repo"'}>Turn on for this device</button>` : ''}</div>
    ${!vapid ? '<p class="tiny mut">Setup pending: the push key is not in config.json yet (see install steps).</p>' : ''}`;
  el.querySelectorAll('[data-tg]').forEach(b => b.onclick = () => commit(st => { const r = st.reminders[b.dataset.tg]; st.reminders[b.dataset.tg] = { ...r, on: !r.on, t: now() }; }));
  el.querySelectorAll('[data-rd]').forEach(b => b.onclick = () => commit(st => { st.reminders[b.dataset.rd] = { ...st.reminders[b.dataset.rd], del: true, t: now() }; }));
  el.querySelector('#addr')?.addEventListener('click', () => {
    const m = modal(`<h3>New reminder</h3>
      <label>What</label><select id="rk"><option value="daily">Today's targets (how many left)</option><option value="weekly">Weekly review</option><option value="deadline">Exam countdown</option><option value="custom">My own message</option></select>
      <label for="rtx">Message (optional)</label><input id="rtx" placeholder="e.g. 10 MCQs before bed">
      <label for="rti">Time</label><select id="rti">${Array.from({ length: 18 }, (_, i) => String(i + 6).padStart(2, '0') + ':00').map(x => `<option ${x === '19:00' ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <label>Days</label><div class="chips" id="rdy">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => `<button class="chip on" data-dy="${i}">${d}</button>`).join('')}</div>
      <div class="row-end"><button class="btn ghost" data-close>Cancel</button><button class="btn" id="rsv">Save</button></div>`);
    m.el.querySelectorAll('[data-dy]').forEach(b => b.onclick = () => b.classList.toggle('on'));
    m.el.querySelector('#rk').onchange = e => { if (e.target.value === 'weekly') m.el.querySelectorAll('[data-dy]').forEach(b => b.classList.toggle('on', b.dataset.dy === '0')); };
    m.el.querySelector('#rsv').onclick = () => {
      const days = [...m.el.querySelectorAll('[data-dy].on')].map(b => +b.dataset.dy);
      commit(st => { st.reminders[uid('r')] = { kind: m.el.querySelector('#rk').value, text: m.el.querySelector('#rtx').value.trim(), time: m.el.querySelector('#rti').value, days, on: true, t: now() }; });
      m.close();
    };
  });
  el.querySelector('#pushon')?.addEventListener('click', () => enablePush(vapid));
}

async function enablePush(vapid) {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('This browser has no push support. On iPhone, add CA Desk to the Home Screen first.');
    const p = await Notification.requestPermission();
    if (p !== 'granted') throw new Error('Notifications were not allowed.');
    const reg = await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(vapid.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - vapid.length % 4) % 4)), c => c.charCodeAt(0));
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    let dev = localStorage.getItem('cad.dev'); if (!dev) { dev = uid('d'); localStorage.setItem('cad.dev', dev); }
    commit(st => { st.pushsubs[dev] = { sub: sub.toJSON(), ua: navigator.userAgent.slice(0, 80), t: now() }; });
    toast('Notifications are on for this device.');
  } catch (e) { toast(e.message, { bad: true, ms: 6000 }); }
}
