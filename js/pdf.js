// Opening ICAI PDFs: private archive copy first (works where icai.org is blocked), cached on the device.
import { gh } from './gh.js';
import { idb } from './store.js';

const lib = () => window.pdfjsLib;
let ready = false;
function init() {
  if (ready) return; ready = true;
  lib().GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
}

export const latest = doc => doc?.versions?.length ? doc.versions[doc.versions.length - 1] : null;
export const versionOf = (doc, path) => doc?.versions?.find(v => v.path === path) || latest(doc);

const open = new Map();
export async function bytesFor(path) {
  let buf = await idb('pdf', path);
  if (!buf) {
    if (!navigator.onLine) throw new Error('This document is not saved on this device yet. Open it once while online.');
    buf = await gh.readBytes(path);
    await idb('pdf', path, buf);
  }
  return buf;
}
export async function isCached(path) { return !!(await idb('pdf', path)); }

// Returns a pdf.js document for a catalog doc (optionally a specific version path)
export function openDoc(doc, path) {
  init();
  const v = path ? { path } : latest(doc);
  if (!v) return Promise.reject(new Error('NOARCHIVE'));
  if (!open.has(v.path)) {
    open.set(v.path, bytesFor(v.path).then(buf =>
      lib().getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false, disableFontFace: false }).promise
    ).catch(e => { open.delete(v.path); throw e; }));
  }
  return open.get(v.path);
}

export async function renderPage(pdf, n, canvas, width) {
  const page = await pdf.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = width / base.width;
  const vp = page.getViewport({ scale: scale * dpr });
  canvas.width = vp.width; canvas.height = vp.height;
  canvas.style.width = width + 'px'; canvas.style.height = (vp.height / dpr) + 'px';
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  return { page, scale, base };
}

export async function renderTextLayer(page, div, scale) {
  const vp = page.getViewport({ scale });
  div.innerHTML = '';
  div.style.width = vp.width + 'px'; div.style.height = vp.height + 'px';
  div.style.setProperty('--scale-factor', scale);
  const tc = await page.getTextContent();
  await lib().renderTextLayer({ textContentSource: tc, container: div, viewport: vp, textDivs: [] }).promise;
}

// Draws parts of pages (regions in PDF points, measured from the top) one under another.
export async function renderRegions(pdf, regions, host, width) {
  host.innerHTML = '';
  for (const r of regions) {
    const page = await pdf.getPage(r.p);
    const base = page.getViewport({ scale: 1 });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = (width / base.width) * dpr;
    const vp = page.getViewport({ scale });
    const full = document.createElement('canvas');
    full.width = vp.width; full.height = vp.height;
    await page.render({ canvasContext: full.getContext('2d'), viewport: vp }).promise;
    const y0 = Math.max(0, (r.y0 ?? 0) - 4) * scale;
    const y1 = Math.min(base.height, (r.y1 ?? base.height) + 4) * scale;
    const c = document.createElement('canvas');
    c.width = vp.width; c.height = Math.max(10, y1 - y0);
    c.getContext('2d').drawImage(full, 0, y0, vp.width, y1 - y0, 0, 0, vp.width, y1 - y0);
    c.style.width = width + 'px'; c.style.height = (c.height / dpr) + 'px';
    c.className = 'crop';
    c.dataset.page = r.p;
    host.append(c);
  }
}

export async function pageTexts(pdf) {
  const out = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const tc = await (await pdf.getPage(i)).getTextContent();
    out.push(tc.items.map(x => x.str).join(' ').replace(/\s+/g, ' ').trim());
  }
  return out;
}
