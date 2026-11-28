// Small helpers shared by every screen.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);

export const now = () => Date.now();
export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Dates are kept as local YYYY-MM-DD strings
export const dkey = (d = new Date()) => {
  const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
export const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return dkey(d); };
export const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
export const fmtD = (s, o = { day: 'numeric', month: 'short' }) => s ? parseD(s).toLocaleDateString('en-IN', o) : '';
export const fmtTs = t => t ? new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
export const ago = t => {
  if (!t) return 'never'; const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago'; return Math.round(s / 86400) + ' days ago';
};

export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const pct = (a, b) => b ? Math.round(a * 100 / b) : 0;

export function toast(msg, opts = {}) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast' + (opts.bad ? ' bad' : '');
  el.innerHTML = `<span>${esc(msg)}</span>`;
  if (opts.action) {
    const b = document.createElement('button'); b.textContent = opts.action;
    b.onclick = () => { opts.onAction?.(); el.remove(); }; el.append(b);
  }
  box.append(el);
  setTimeout(() => el.remove(), opts.ms || 4000);
}

// Modal dialog built into the page. Returns {el, close}.
export function modal(html, { wide = false, onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); document.removeEventListener('keydown', key); onClose?.(); };
  const key = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  wrap.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  setTimeout(() => wrap.querySelector('input,textarea,select,button:not([data-close])')?.focus(), 30);
  return { el: wrap.firstElementChild, close };
}

export function confirmBox(title, text, okLabel = 'Yes', danger = false) {
  return new Promise(res => {
    const m = modal(`<h3>${esc(title)}</h3><p class="mut">${esc(text)}</p>
      <div class="row-end"><button class="btn ghost" data-close>Cancel</button><button class="btn ${danger ? 'danger' : ''}" id="okb">${esc(okLabel)}</button></div>`,
      { onClose: () => res(false) });
    m.el.querySelector('#okb').onclick = () => { res(true); m.close(); };
  });
}

// Only a small allow-list of tags survives in rich notes.
const OK_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'P', 'BR', 'DIV', 'MARK', 'H3', 'H4', 'BLOCKQUOTE', 'SPAN']);
export function cleanHTML(html) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const walk = n => {
    [...n.childNodes].forEach(c => {
      if (c.nodeType === 1) {
        if (!OK_TAGS.has(c.tagName)) { c.replaceWith(...c.childNodes); walk(n); return; }
        [...c.attributes].forEach(a => c.removeAttribute(a.name));
        walk(c);
      } else if (c.nodeType !== 3) c.remove();
    });
  };
  walk(doc.body.firstChild);
  return doc.body.firstChild.innerHTML;
}
export const textOf = html => new DOMParser().parseFromString(html || '', 'text/html').body.textContent || '';

export function b64encode(str) {
  const bytes = new TextEncoder().encode(str); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function b64bytes(buf) {
  const bytes = new Uint8Array(buf); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export const b64decode = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), c => c.charCodeAt(0)));

export async function sha256hex(buf) {
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function copyText(t) {
  return navigator.clipboard?.writeText(t).then(() => true, () => false) ?? Promise.resolve(false);
}

export const STATUS = ['Not started', 'Studying', 'Done', 'Revised ×1', 'Revised ×2'];
export const STATUS_SHORT = ['To do', 'Studying', 'Done', 'Rev 1', 'Rev 2'];
export const PAPER_COLORS = { 1: 'var(--p1)', 2: 'var(--p2)', 3: 'var(--p3)', 4: 'var(--p4)', 5: 'var(--p5)', 6: 'var(--p6)' };
