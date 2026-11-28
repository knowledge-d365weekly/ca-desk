// Library: every ICAI document per paper with version history, ICAI check, manual add, offline save.
import { S, docs, commit, readOnly, loadContent } from '../store.js';
import { gh } from '../gh.js';
import { esc, modal, toast, ago, fmtTs, now, b64bytes, sha256hex, uid } from '../util.js';
import { icon } from '../icons.js';
import { latest, isCached, bytesFor, openDoc, pageTexts } from '../pdf.js';

export const TYPES = { sm: 'Study material', 'sm-extra': 'Study material (other parts)', rtp: 'RTP', mtp: 'MTP', pyq: 'Past papers', sa: 'Suggested answers', other: 'Other ICAI' };
const ui = { paper: 'all', type: 'all', q: '' };

export async function render(view, _p, { setTitle }) {
  setTitle('Library', `<button class="btn sm ghost" id="chk">${icon('refresh')} Check ICAI now</button>${readOnly() ? '' : `<button class="btn sm" id="add">${icon('plus')} Add</button>`}`);
  const seenBefore = S.state.seen?.catalog || 0;
  const all = docs();
  const papers = S.content.syllabus?.papers || [];
  const filt = d => (ui.paper === 'all' || String(d.paper) === ui.paper) && (ui.type === 'all' || d.type === ui.type || (ui.type === 'sm' && d.type === 'sm-extra'))
    && (!ui.q || (d.title + ' ' + (d.attempt || '') + ' ' + (d.applicable || '')).toLowerCase().includes(ui.q.toLowerCase()));
  const list = all.filter(filt);
  view.innerHTML = `
    <div class="chips" style="margin-bottom:8px">${[['all', 'All papers'], ...papers.map(p => [String(p.no), 'Paper ' + p.no])].map(([k, l]) => `<button class="chip ${ui.paper === k ? 'on' : ''}" data-p="${k}">${l}</button>`).join('')}</div>
    <div class="chips" style="margin-bottom:12px">${[['all', 'All types'], ['sm', 'Study material'], ['rtp', 'RTP'], ['mtp', 'MTP'], ['pyq', 'Past papers'], ['sa', 'Suggested answers'], ['other', 'Other']].map(([k, l]) => `<button class="chip ${ui.type === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    <div class="spread" style="margin-bottom:10px"><input id="lq" type="search" placeholder="Search documents…" value="${esc(ui.q)}" style="max-width:420px">
      <span class="small mut" id="runinfo">ICAI last checked: …</span></div>
    <div id="groups"></div>`;
  view.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { ui.paper = b.dataset.p; render(view, _p, { setTitle }); });
  view.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { ui.type = b.dataset.t; render(view, _p, { setTitle }); });
  const lq = view.querySelector('#lq'); lq.oninput = () => { ui.q = lq.value; draw(); };
  async function draw() {
    const list = all.filter(filt);
    const groups = {};
    list.forEach(d => { const k = `${d.paper}|${d.type === 'sm-extra' ? 'sm' : d.type}`; (groups[k] ||= []).push(d); });
    const keys = Object.keys(groups).sort();
    const box = view.querySelector('#groups');
    box.innerHTML = keys.length ? keys.map(k => {
      const [pn, t] = k.split('|'); const p = papers.find(x => String(x.no) === pn);
      return `<div class="card white" style="margin-bottom:14px"><div class="spread"><h3 style="margin:0"><span class="dot" style="background:var(--p${pn});margin-right:8px"></span>Paper ${pn}${p ? ': ' + esc(p.short) : ''} · ${TYPES[t] || t}</h3>
        <button class="btn sm ghost" data-save="${k}">${icon('download')} Save for offline</button></div>
        <div class="list">${groups[k].map(d => rowHTML(d, seenBefore)).join('')}</div></div>`;
    }).join('') : `<div class="empty"><h3>Nothing here yet</h3><p>Try another filter, or run “Check ICAI now”.</p></div>`;
    for (const el of box.querySelectorAll('[data-cache]')) { const v = latest(all.find(d => d.id === el.dataset.cache)); if (v && await isCached(v.path)) el.textContent = '✓ on this device'; }
    box.querySelectorAll('[data-ver]').forEach(b => b.onclick = () => versions(all.find(d => d.id === b.dataset.ver)));
    box.querySelectorAll('[data-save]').forEach(b => b.onclick = () => saveOffline(groups[b.dataset.save], b));
  }
  draw();
  document.querySelector('#chk').onclick = () => checkNow(view);
  document.querySelector('#add')?.addEventListener('click', () => addDoc());
  runInfo(view);
  if (!readOnly()) setTimeout(() => commit(st => { st.seen = { ...st.seen, catalog: now(), t: now() }; }, { silent: true }), 4000);
}

function rowHTML(d, seen) {
  const v = latest(d);
  const isNew = v?.found && seen && v.found > seen;
  return `<div class="li">
    <div class="grow"><a class="t" href="#reader/${d.id}">${esc(d.title)}</a>${isNew ? ' <span class="badge">New</span>' : ''}${d.manual ? ' <span class="badge soft">added by you</span>' : ''}
      <div class="tiny mut">${esc(d.attempt || d.applicable || '')}${d.module ? ' · ' + esc(d.module) : ''} · ${v ? `v${d.versions.length} · ${v.date || ''}${v.pages ? ' · ' + v.pages + ' pages' : ''}` : 'not archived yet (open on ICAI)'} · <span data-cache="${d.id}"></span></div></div>
    ${d.versions?.length > 1 ? `<button class="btn sm ghost" data-ver="${d.id}">History</button>` : ''}
    ${d.url ? `<a class="btn sm ghost icon" href="${esc(d.url)}" target="_blank" rel="noopener" title="Open on icai.org">${icon('link')}</a>` : ''}
    <a class="btn sm" href="#reader/${d.id}">Open</a></div>`;
}

async function runInfo(view) {
  const el = view.querySelector('#runinfo');
  try {
    const r = await gh.lastRun('icai-sync.yml');
    el.textContent = r ? `ICAI last checked ${ago(new Date(r.updated_at).getTime())}${r.status !== 'completed' ? ' · running now…' : r.conclusion !== 'success' ? ' · last check had a problem' : ''}` : 'ICAI not checked yet';
  } catch { el.textContent = S.content.catalog?.updated ? `Catalog updated ${S.content.catalog.updated}` : ''; }
}

async function checkNow(view) {
  try {
    await gh.dispatch('icai-sync.yml');
    toast('Checking ICAI now. New files appear here in a few minutes.');
    setTimeout(() => runInfo(view), 4000);
    const poll = setInterval(async () => {
      const r = await gh.lastRun('icai-sync.yml').catch(() => null);
      if (r && r.status === 'completed' && Date.now() - new Date(r.updated_at).getTime() < 120000) {
        clearInterval(poll); await loadContent(); toast(r.conclusion === 'success' ? 'ICAI check finished' : 'ICAI check finished with a problem; see GitHub Actions', { bad: r.conclusion !== 'success' });
      }
    }, 20000);
    setTimeout(() => clearInterval(poll), 15 * 60000);
  } catch (e) { toast(e.status === 403 ? 'Your access key needs “Actions: Read and write”.' : 'Could not start the check: ' + e.message, { bad: true }); }
}

function versions(d) {
  const vs = [...(d.versions || [])].reverse();
  const cmp = !!S.state.settings.compare;
  const m = modal(`<h3>Version history</h3><p class="small mut">${esc(d.title)}</p>
    <table><thead><tr><th>Version</th><th>Found</th><th>Size</th><th></th></tr></thead><tbody>
    ${vs.map((v, i) => `<tr><td>v${vs.length - i}</td><td>${esc(v.date || '')}</td><td class="num">${v.size ? (v.size / 1048576).toFixed(1) + ' MB' : ''}</td>
      <td><a class="btn sm ghost" href="#reader/${d.id}/1/${encodeURIComponent(v.path)}">Open</a></td></tr>`).join('')}</tbody></table>
    ${cmp && vs.length > 1 ? `<div class="row-end"><button class="btn soft" id="cmp">Compare latest two</button></div><div id="cmpout"></div>` : `<p class="tiny mut">${vs.length > 1 ? 'Turn on “Compare versions” in Settings to see which pages changed.' : ''}</p>`}
    <div class="row-end"><button class="btn" data-close>Close</button></div>`, { wide: true });
  m.el.querySelectorAll('a').forEach(a => a.addEventListener('click', () => m.close()));
  m.el.querySelector('#cmp')?.addEventListener('click', async () => {
    const out = m.el.querySelector('#cmpout'); out.innerHTML = '<div class="loading"><span class="spin"></span>Comparing pages…</div>';
    try {
      const [a, b] = await Promise.all([openDoc(d, vs[1].path), openDoc(d, vs[0].path)]);
      const [ta, tb] = await Promise.all([pageTexts(a), pageTexts(b)]);
      const changed = [];
      for (let i = 0; i < Math.max(ta.length, tb.length); i++) if (ta[i] !== tb[i]) changed.push(i + 1);
      out.innerHTML = `<p>${ta.length !== tb.length ? `Page count changed: ${ta.length} → ${tb.length}. ` : ''}${changed.length ? `Pages with changed text in the new version: <b>${changed.slice(0, 60).join(', ')}${changed.length > 60 ? '…' : ''}</b>` : 'No text changes found.'}</p>`;
    } catch (e) { out.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  });
}

async function saveOffline(list, btn) {
  const vs = list.map(latest).filter(Boolean);
  if (!vs.length) { toast('These are not archived yet.'); return; }
  btn.disabled = true; let n = 0;
  for (const v of vs) { try { await bytesFor(v.path); } catch { } btn.textContent = `Saving ${++n}/${vs.length}…`; }
  btn.textContent = '✓ Saved'; toast(`${n} files are on this device now`);
}

function addDoc() {
  const papers = S.content.syllabus?.papers || [];
  const m = modal(`<h3>Add an ICAI document</h3>
    <p class="small mut">For MTPs, past papers, suggested answers or anything the weekly check missed.</p>
    <label for="at">Title</label><input id="at" placeholder="e.g. MTP Series I – Paper 3 – Questions" required>
    <div class="grid g2"><div><label for="ap">Paper</label><select id="ap">${papers.map(p => `<option value="${p.no}">Paper ${p.no}</option>`).join('')}</select></div>
      <div><label for="aty">Type</label><select id="aty">${Object.entries(TYPES).filter(([k]) => k !== 'sm-extra').map(([k, l]) => `<option value="${k}" ${k === 'mtp' ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
    <label for="aa">Attempt (e.g. May 2027)</label><input id="aa">
    <label for="au">ICAI PDF link (resource.cdn.icai.org/…)</label><input id="au" placeholder="https://resource.cdn.icai.org/…pdf">
    <p class="tiny mut" style="margin:6px 0">…or upload the PDF from this device (works when icai.org is blocked here: download it on your phone, then upload)</p>
    <input id="af" type="file" accept="application/pdf">
    <div id="aerr" class="err"></div>
    <div class="row-end"><button class="btn ghost" data-close>Cancel</button><button class="btn" id="asave">Add</button></div>`);
  m.el.querySelector('#asave').onclick = async () => {
    const g = id => m.el.querySelector(id), err = g('#aerr'), btn = g('#asave');
    const title = g('#at').value.trim(), url = g('#au').value.trim(), file = g('#af').files[0];
    if (!title) { err.textContent = 'Add a title.'; return; }
    if (!url && !file) { err.textContent = 'Paste a link or choose a PDF.'; return; }
    if (url && !/^https:\/\/([a-z0-9-]+\.)*icai\.(org|in)\//i.test(url)) { err.textContent = 'Only ICAI links (icai.org) are accepted, to keep content official.'; return; }
    btn.disabled = true; btn.textContent = 'Saving…';
    try {
      const id = 'man-' + uid();
      const doc = { id, title, paper: g('#ap').value, type: g('#aty').value, attempt: g('#aa').value.trim(), url: url || '', manual: true, versions: [], t: now() };
      if (file) {
        const buf = await file.arrayBuffer();
        const sha = await sha256hex(buf);
        const path = `archive/manual/${sha.slice(0, 16)}.pdf`;
        await gh.writeBase64(path, b64bytes(buf), `add ${title}`);
        doc.versions.push({ path, sha256: sha, size: buf.byteLength, date: new Date().toISOString().slice(0, 10), found: now(), uploaded: true });
      }
      const cur = await gh.readJSON('content/manual.json');
      const data = cur?.data || { docs: {} };
      data.docs[id] = doc;
      await gh.writeJSON('content/manual.json', data, cur?.sha, `add document ${title}`);
      if (url && !file) gh.dispatch('icai-sync.yml', { url }).catch(() => { });
      await loadContent();
      toast(file ? 'Added and saved.' : 'Added. The archive copy appears after the next ICAI check (started now).');
      m.close();
    } catch (e) { err.textContent = e.message; btn.disabled = false; btn.textContent = 'Add'; }
  };
}
