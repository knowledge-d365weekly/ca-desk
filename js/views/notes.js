// Notes: my summary per chapter/unit (rich text), highlights and page notes from the reader, links and videos.
import { S, commit, readOnly, nodeOf, pathOf, papersFor, docById } from '../store.js';
import { esc, modal, toast, now, uid, cleanHTML, textOf, debounce } from '../util.js';
import { icon } from '../icons.js';

export const keep = true;
export const ytId = u => { const m = String(u).match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/); return m ? m[1] : null; };
export function qrImg(text) {
  try { const q = window.qrcode(0, 'M'); q.addData(text); q.make(); return `<div class="qr"><img alt="QR code to open on your phone" src="${q.createDataURL(5, 2)}"></div>`; } catch { return ''; }
}
export function linkCard(id, l, editable) {
  const y = ytId(l.url);
  return `<div class="note" style="margin-bottom:10px">
    <div class="spread"><a href="${esc(l.url)}" target="_blank" rel="noopener"><b>${esc(l.title || l.url)}</b></a>
      <div class="row">${y ? `<button class="btn sm soft" data-play="${id}">${icon('play')} Watch here</button>` : ''}<button class="btn sm ghost" data-qr="${id}">QR for phone</button>${editable ? `<button class="btn sm ghost icon" data-dell="${id}" aria-label="Remove link">${icon('x')}</button>` : ''}</div></div>
    ${l.why ? `<div class="small mut">${esc(l.why)}</div>` : ''}<div data-slot="${id}"></div></div>`;
}
export function wireLinks(root, rerender) {
  root.querySelectorAll('[data-play]').forEach(b => b.onclick = () => {
    const l = S.state.links[b.dataset.play], slot = root.querySelector(`[data-slot="${b.dataset.play}"]`);
    slot.innerHTML = `<div class="yt" style="margin-top:8px"><iframe src="https://www.youtube-nocookie.com/embed/${ytId(l.url)}?rel=0" title="${esc(l.title || 'Video')}" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>
      <p class="tiny mut">If the video doesn't load, YouTube is blocked on this network: scan the QR with your phone.</p>`;
  });
  root.querySelectorAll('[data-qr]').forEach(b => b.onclick = () => {
    const l = S.state.links[b.dataset.qr], slot = root.querySelector(`[data-slot="${b.dataset.qr}"]`);
    slot.innerHTML = `<div class="row" style="margin-top:8px">${qrImg(l.url)}<span class="small mut">Scan with your phone camera to open it there.</span></div>`;
  });
  root.querySelectorAll('[data-dell]').forEach(b => b.onclick = () => { commit(st => { st.links[b.dataset.dell] = { ...st.links[b.dataset.dell], del: true, t: now() }; }, { silent: true }); rerender(); });
}
export function addLink(node, done) {
  const m = modal(`<h3>Save a link</h3><label for="lu">Link (YouTube, article, ICAI page…)</label><input id="lu" type="url" placeholder="https://">
    <label for="lt">Title</label><input id="lt" placeholder="e.g. AS 2 lecture by …"><label for="lw">Why it's useful (optional)</label><input id="lw">
    <div class="row-end"><button class="btn ghost" data-close>Cancel</button><button class="btn" id="ls">Save</button></div>`);
  m.el.querySelector('#ls').onclick = () => {
    const url = m.el.querySelector('#lu').value.trim();
    if (!/^https?:\/\//i.test(url)) { toast('Paste a full link starting with https://', { bad: true }); return; }
    commit(st => { st.links[uid('l')] = { node, url, title: m.el.querySelector('#lt').value.trim(), why: m.el.querySelector('#lw').value.trim(), t: now() }; }, { silent: true });
    m.close(); done?.();
  };
}

export async function render(view, params, { setTitle }) {
  const node = params[0] === 'node' ? params[1] : null;
  if (!node) return overview(view, setTitle);
  const n = nodeOf(node); if (!n) { view.innerHTML = '<div class="empty">Not found</div>'; return; }
  setTitle('Notes', `<a class="btn sm ghost" href="#notes">All notes</a><a class="btn sm ghost" href="#flow/new/${node}">${icon('flow')} New flow</a>`);
  const key = 'sum:' + node;
  const sum = S.state.notes[key];
  const ro = readOnly();
  const draw = () => {
    const pn = Object.entries(S.state.notes).filter(([k, v]) => !v.del && k !== key && v.node === node);
    const hls = Object.entries(S.state.hl).filter(([, h]) => !h.del && h.node === node);
    const links = Object.entries(S.state.links).filter(([, l]) => !l.del && l.node === node);
    const flows = Object.entries(S.state.flows).filter(([, f]) => !f.del && f.node === node);
    view.querySelector('#side').innerHTML = `
      <div class="card"><div class="spread"><h3 style="margin:0">Links &amp; videos</h3>${ro ? '' : `<button class="btn sm soft" id="al">${icon('plus')} Add</button>`}</div><div style="margin-top:10px">${links.map(([id, l]) => linkCard(id, l, !ro)).join('') || '<p class="small mut">Save lectures and articles for this topic.</p>'}</div></div>
      <div class="card"><h3>From the reader</h3>${[...pn.map(([, v]) => ({ p: v.page, doc: v.doc, h: `<div class="note small"><a class="tiny" href="#reader/${v.doc}/${v.page}">Page ${v.page}</a><div>${v.html}</div></div>` })),
        ...hls.map(([, h]) => ({ p: h.page, doc: h.doc, h: `<div class="note small"><a class="tiny" href="#reader/${h.doc}/${h.page}">Highlight p.${h.page}</a><div><mark>${esc(h.text)}</mark></div>${h.note ? `<div class="tiny mut">✎ ${esc(h.note)}</div>` : ''}</div>` }))]
        .sort((a, b) => a.p - b.p).map(x => x.h).join('<div style="height:8px"></div>') || '<p class="small mut">Highlights and page notes you make while reading appear here.</p>'}</div>
      ${flows.length ? `<div class="card"><h3>Flow diagrams</h3>${flows.map(([id, f]) => `<a class="prow" style="grid-template-columns:1fr auto" href="#flow/${id}"><span>${esc(f.title || 'Flow')}</span>${icon('chev')}</a>`).join('')}</div>` : ''}`;
    view.querySelector('#al')?.addEventListener('click', () => addLink(node, draw));
    wireLinks(view.querySelector('#side'), draw);
  };
  view.innerHTML = `<p class="tiny mut" style="margin:0 0 4px">${esc(pathOf(node).slice(0, -1).map(x => x.title).join(' › '))}</p>
    <div class="spread"><h2>${esc(n.title)}</h2>${n.doc ? `<a class="btn sm ghost" href="#reader/${n.doc}">${icon('library')} Open ICAI material</a>` : ''}</div>
    <div class="grid g2" style="align-items:start">
      <div class="card white"><div class="spread"><h3 style="margin:0">My summary</h3><span class="tiny mut" id="svd">${sum ? 'Saved' : ''}</span></div>
        <p class="tiny mut">Your own words. It goes into your Final notes for revision.</p>
        ${ro ? `<div class="note">${sum?.html || '<span class="mut">No summary yet.</span>'}</div>` : `
        <div class="edbar" role="toolbar" aria-label="Formatting"><button data-cmd="bold" title="Bold"><b>B</b></button><button data-cmd="italic" title="Italic"><i>I</i></button><button data-cmd="underline" title="Underline"><u>U</u></button>
          <button data-cmd="insertUnorderedList" title="Bullets">•</button><button data-cmd="insertOrderedList" title="Numbers">1.</button><button data-cmd="hilite" title="Highlight" style="background:#ffe680;color:#141b33">H</button><button data-cmd="formatBlock" data-v="H4" title="Heading">H</button><button data-cmd="removeFormat" title="Clear formatting">⌫</button></div>
        <div class="editor" id="ed" contenteditable="true" aria-label="My summary">${sum?.html || ''}</div>`}
      </div>
      <div class="grid" id="side"></div>
    </div>`;
  draw();
  if (!ro) {
    const ed = view.querySelector('#ed');
    const save = debounce(() => {
      const html = cleanHTML(ed.innerHTML);
      commit(st => { st.notes[key] = { node, html, kind: 'summary', t: now() }; }, { silent: true });
      view.querySelector('#svd').textContent = 'Saved';
    }, 900);
    ed.addEventListener('input', () => { view.querySelector('#svd').textContent = 'Saving…'; save(); });
    view.querySelectorAll('[data-cmd]').forEach(b => b.onmousedown = e => {
      e.preventDefault();
      if (b.dataset.cmd === 'hilite') {
        const s = window.getSelection(); if (!s.rangeCount || s.isCollapsed) return;
        const r = s.getRangeAt(0); const mk = document.createElement('mark'); try { r.surroundContents(mk); } catch { document.execCommand('hiliteColor', false, '#ffe680'); }
      } else document.execCommand(b.dataset.cmd, false, b.dataset.v || null);
      ed.dispatchEvent(new Event('input'));
    });
  }
}

function overview(view, setTitle) {
  setTitle('Notes');
  const ui = { q: '' };
  const papers = papersFor();
  const byNode = {};
  const add = (n, kind) => { if (!n) return; (byNode[n] ||= { s: 0, n: 0, h: 0, l: 0, f: 0 })[kind]++; };
  Object.entries(S.state.notes).forEach(([k, v]) => !v.del && add(v.node, k.startsWith('sum:') ? 's' : 'n'));
  Object.values(S.state.hl).forEach(v => !v.del && add(v.node, 'h'));
  Object.values(S.state.links).forEach(v => !v.del && add(v.node, 'l'));
  Object.values(S.state.flows).forEach(v => !v.del && add(v.node, 'f'));
  const draw = () => {
    const q = ui.q.toLowerCase();
    const hits = q ? Object.entries(S.state.notes).filter(([, v]) => !v.del && textOf(v.html).toLowerCase().includes(q)) : [];
    view.querySelector('#nl').innerHTML = q ? (hits.map(([k, v]) => `<a class="li" style="color:inherit;text-decoration:none" href="#notes/node/${v.node}"><div class="grow"><b>${esc(nodeOf(v.node)?.title || 'Note')}</b><div class="small mut">${esc(textOf(v.html).slice(0, 160))}</div></div>${icon('chev')}</a>`).join('') || '<div class="empty">No notes match.</div>')
      : papers.map(p => `<div class="card white" style="margin-bottom:12px"><h3><span class="dot" style="background:var(--p${p.no});margin-right:8px"></span>${esc(p.title)}</h3><div class="list">${units(p).map(u => {
        const c = byNode[u.id]; return `<a class="li" style="color:inherit;text-decoration:none;min-height:44px" href="#notes/node/${u.id}"><span class="grow">${esc(u.title)}</span>${c ? `<span class="tiny mut">${[c.s && 'summary', c.n && c.n + ' notes', c.h && c.h + ' highlights', c.l && c.l + ' links', c.f && c.f + ' flows'].filter(Boolean).join(' · ')}</span>` : '<span class="tiny mut">add</span>'}${icon('chev')}</a>`;
      }).join('')}</div></div>`).join('');
  };
  view.innerHTML = `<div class="spread" style="margin-bottom:12px"><input id="nq" type="search" placeholder="Search my notes…" style="max-width:420px"><a class="btn soft" href="#revision/final">Final notes</a></div><div id="nl"></div>`;
  view.querySelector('#nq').oninput = e => { ui.q = e.target.value; draw(); };
  draw();
}
// leaves plus chapters-with-units (so a chapter summary is possible too)
function units(p) {
  const out = []; const w = (n, d) => { if (d > 0 && (/\.c[^.]+$/.test(n.id) || !n.kids?.length)) out.push(n); (n.kids || []).forEach(k => w(k, d + 1)); }; w(p, 0); return out;
}
