// Settings: theme, connect another device (QR), compare versions switch, backup/restore, disconnect.
import { S, commit, merge, blank, readOnly } from '../store.js';
import { getToken, setToken, login, repoCfg } from '../gh.js';
import { esc, now, toast, confirmBox, modal } from '../util.js';
import { icon } from '../icons.js';
import { applyTheme } from '../app.js';
import { qrImg } from './notes.js';

export async function render(view, _p, { setTitle }) {
  setTitle('Settings');
  const s = S.state.settings, p = S.state.profile, { owner, repo } = repoCfg();
  view.innerHTML = `<div class="grid g2" style="align-items:start">
    <div class="card white"><h3>Look</h3>
      <div class="seg" role="group" aria-label="Theme">${[['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button data-th="${k}" class="${(s.theme || 'auto') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <h3 style="margin-top:18px">Features</h3>
      <div class="li"><div class="grow"><b>Compare versions</b><div class="small mut">In Library → History, show which pages changed between two ICAI versions.</div></div>
        <button class="btn sm ${s.compare ? 'ok' : 'ghost'}" id="cmp">${s.compare ? 'On' : 'Off'}</button></div>
      <h3 style="margin-top:18px">My details</h3>
      <p class="small">${esc(p.name || '')} · ${esc(p.attempt || '')} · ${(p.groups || []).map(g => g === 1 ? 'Group I' : 'Group II').join(' + ')}</p>
      <a class="btn ghost" href="#setup">Run quick start again</a> <a class="btn ghost" href="#plan">Exam dates &amp; hours</a>
    </div>
    <div class="card white"><h3>This device</h3>
      <p class="small">Signed in to GitHub as <b>${esc(login() || '')}</b>. Data repo: <b>${esc(owner)}/${esc(repo)}</b>.</p>
      <button class="btn" id="qr">Connect my phone (QR)</button>
      <p class="tiny mut">Shows a QR code that signs your phone in with the same key. Scan it with the phone camera. Keep it private.</p>
      <h3 style="margin-top:18px">Backup</h3>
      <p class="small mut">Everything already saves to GitHub. This is an extra copy you keep.</p>
      <div class="row"><button class="btn ghost" id="exp">${icon('download')} Download backup</button>
        <label class="btn ghost" style="margin:0">${icon('plus')} Restore from file<input type="file" id="imp" accept="application/json" class="sr"></label></div>
      <h3 style="margin-top:18px">Disconnect</h3>
      <button class="btn danger" id="out">Remove the key from this device</button>
    </div></div>`;
  view.querySelectorAll('[data-th]').forEach(b => b.onclick = () => { commit(st => { st.settings = { ...st.settings, theme: b.dataset.th, t: now() }; }); applyTheme(); });
  view.querySelector('#cmp').onclick = () => commit(st => { st.settings = { ...st.settings, compare: !st.settings.compare, t: now() }; });
  view.querySelector('#qr').onclick = () => {
    const url = location.href.split('#')[0] + '#connect=' + encodeURIComponent(getToken());
    modal(`<h3>Scan with your phone</h3><div style="text-align:center">${qrImg(url)}</div><p class="small mut">Opens CA Desk on the phone and connects it. Then use “Add to Home screen” to install it like an app.</p><div class="row-end"><button class="btn" data-close>Done</button></div>`);
  };
  view.querySelector('#exp').onclick = () => {
    const blob = new Blob([JSON.stringify(S.state, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `ca-desk-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  view.querySelector('#imp').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data.nodes || !data.profile) throw new Error('This is not a CA Desk backup file.');
      if (!(await confirmBox('Restore this backup?', 'It is merged with what you have now: the newer of each item is kept. Nothing is deleted.', 'Restore'))) return;
      commit(st => { const m = merge(st, merge(blank(), data)); Object.assign(st, m); });
      toast('Backup restored');
    } catch (x) { toast(x.message, { bad: true }); }
  };
  view.querySelector('#out').onclick = async () => {
    if (S.dirty && !(await confirmBox('Some changes are not uploaded yet', 'Go online first so they reach GitHub, or they stay only on this device.', 'Disconnect anyway', true))) return;
    if (!(await confirmBox('Disconnect this device?', 'Your data stays safe in GitHub. You will need the key again to sign in here.', 'Disconnect', true))) return;
    setToken(null); location.hash = 'connect'; location.reload();
  };
}
