// GitHub REST API. Everything goes to api.github.com, the only host the laptop can reach.
import { CONFIG } from './config.js';
import { b64encode, b64decode } from './util.js';

const LS = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { } },
};
export const API = () => LS.get('cad.api') || 'https://api.github.com';
export const repoCfg = () => ({
  owner: LS.get('cad.owner') || CONFIG.dataOwner,
  repo: LS.get('cad.repo') || CONFIG.dataRepo,
  branch: CONFIG.branch || 'main',
});
export const getToken = () => LS.get('cad.token');
export const setToken = t => LS.set('cad.token', t);
export const setRepo = (owner, repo) => { LS.set('cad.owner', owner); LS.set('cad.repo', repo); };
export const login = () => LS.get('cad.login');
export const setLogin = l => LS.set('cad.login', l);

export class GHError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

async function call(path, { method = 'GET', body, accept = 'application/vnd.github+json', raw = false, token } = {}) {
  const t = token || getToken();
  const res = await fetch(API() + path, {
    method,
    headers: {
      Accept: accept,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(t ? { Authorization: 'Bearer ' + t } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).message || msg; } catch { }
    throw new GHError(res.status, msg);
  }
  if (raw) return res;
  if (res.status === 204) return null;
  return res.json();
}

const rp = p => { const { owner, repo } = repoCfg(); return `/repos/${owner}/${repo}${p}`; };
const enc = path => path.split('/').map(encodeURIComponent).join('/');

export const gh = {
  user: token => call('/user', { token }),
  repoInfo: token => call(rp(''), { token }),

  // JSON file from the data repo -> {data, sha}; null if missing
  async readJSON(path) {
    const { branch } = repoCfg();
    try {
      const j = await call(rp(`/contents/${enc(path)}?ref=${branch}`));
      let text;
      if (j.content && j.encoding === 'base64') text = b64decode(j.content);
      else {
        const r = await call(rp(`/contents/${enc(path)}?ref=${branch}`), { accept: 'application/vnd.github.raw', raw: true });
        text = await r.text();
      }
      return { data: JSON.parse(text), sha: j.sha };
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  },

  async writeJSON(path, data, sha, message) {
    const { branch } = repoCfg();
    const r = await call(rp(`/contents/${enc(path)}`), {
      method: 'PUT',
      body: { message: message || `update ${path}`, content: b64encode(JSON.stringify(data)), sha: sha || undefined, branch },
    });
    return r.content.sha;
  },

  async writeBase64(path, b64, message, sha) {
    const { branch } = repoCfg();
    const r = await call(rp(`/contents/${enc(path)}`), { method: 'PUT', body: { message, content: b64, branch, sha: sha || undefined } });
    return r.content.sha;
  },

  // Binary file (PDF) from the data repo
  async readBytes(path) {
    const { branch } = repoCfg();
    try {
      const r = await call(rp(`/contents/${enc(path)}?ref=${branch}`), { accept: 'application/vnd.github.raw', raw: true });
      return await r.arrayBuffer();
    } catch (e) {
      if (e.status === 404 || e.status === 401) throw e;
      // fallback that stays on api.github.com: fetch the file by its blob id
      const meta = await call(rp(`/contents/${enc(path)}?ref=${branch}`));
      const r = await call(rp(`/git/blobs/${meta.sha}`), { accept: 'application/vnd.github.raw', raw: true });
      return r.arrayBuffer();
    }
  },

  async list(path) {
    const { branch } = repoCfg();
    try { return await call(rp(`/contents/${enc(path)}?ref=${branch}`)); } catch (e) { if (e.status === 404) return []; throw e; }
  },

  dispatch: (workflow, inputs = {}) => call(rp(`/actions/workflows/${workflow}/dispatches`), {
    method: 'POST', body: { ref: repoCfg().branch, inputs },
  }),
  lastRun: async workflow => {
    const j = await call(rp(`/actions/workflows/${workflow}/runs?per_page=1`));
    return j.workflow_runs?.[0] || null;
  },
  issue: (title, body, labels = []) => call(rp('/issues'), { method: 'POST', body: { title, body, labels } }),
};
