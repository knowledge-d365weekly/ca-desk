// One-time GitHub connection on this device.
import { CONFIG } from '../config.js';
import { esc } from '../util.js';
import { gh, setToken, setLogin, repoCfg, setRepo } from '../gh.js';

export async function render(view, params) {
  const { owner, repo } = repoCfg();
  const fromQR = params[0] || '';
  view.innerHTML = `
  <div class="center">
    <div class="card hero" style="margin:10px 0 18px">
      <div class="logo" style="padding:0 0 10px;color:#fff"><i style="background:#fff;color:var(--cob)">✓</i>${esc(CONFIG.appName)}</div>
      <h1 style="color:#fff">Connect your GitHub account</h1>
      <p class="mut" style="margin:0">One time on each device. Your progress is saved to the private repo <b>${esc(owner)}/${esc(repo)}</b>.</p>
    </div>
    ${fromQR ? `<div class="card" style="margin-bottom:14px"><b>Code received from your other device.</b> Tap Connect to finish.</div>` : `
    <div class="card white">
      <h3>Get your access key (about 1 minute)</h3>
      <ol class="steps">
        <li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub → New fine-grained token</a> (sign in if asked).</li>
        <li>Name it <b>CA Desk</b>. Set <b>Resource owner</b> to <b>${esc(owner)}</b>. Set <b>Expiration</b> to 1 year.</li>
        <li>Under <b>Repository access</b> choose <b>Only select repositories</b> → <b>${esc(repo)}</b>.</li>
        <li>Under <b>Permissions → Repository</b> set <b>Contents</b>, <b>Issues</b> and <b>Actions</b> to <b>Read and write</b>.</li>
        <li>Click <b>Generate token</b>, copy it, and paste it below.</li>
      </ol>
    </div>`}
    <form class="card" id="cf" style="margin-top:14px">
      <label for="tok">Access key</label>
      <input id="tok" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…" value="${esc(fromQR)}" required>
      <div id="err" class="err" role="alert"></div>
      <details style="margin-top:12px"><summary class="small mut">Different data repo?</summary>
        <div class="grid g2" style="margin-top:6px">
          <div><label for="own">Owner</label><input id="own" value="${esc(owner)}"></div>
          <div><label for="rep">Repo</label><input id="rep" value="${esc(repo)}"></div>
        </div>
      </details>
      <div class="row-end"><button class="btn" id="go" type="submit">Connect</button></div>
      <p class="tiny mut" style="margin:10px 0 0">The key stays on this device only. It can open only the one study repo. You can remove it any time in Settings or on GitHub.</p>
    </form>
  </div>`;
  if (fromQR) history.replaceState(null, '', location.pathname + '#connect');
  const f = view.querySelector('#cf');
  f.onsubmit = async e => {
    e.preventDefault();
    const t = f.tok.value.trim(), err = f.querySelector('#err'), btn = f.querySelector('#go');
    err.textContent = ''; btn.disabled = true; btn.textContent = 'Checking…';
    try {
      const own = f.own.value.trim(), rep = f.rep.value.trim();
      if (own !== CONFIG.dataOwner || rep !== CONFIG.dataRepo) setRepo(own, rep);
      const u = await gh.user(t);
      setToken(t); setLogin(u.login);
      try { await gh.repoInfo(); }
      catch (x) {
        setToken(null);
        throw new Error(x.status === 404 ? `Signed in as ${u.login}, but the key can't open ${own}/${rep}. Check step 3 (repository access) and that you're a member of ${own}.` : x.message);
      }
      location.hash = 'today';
      location.reload();
    } catch (x) {
      err.textContent = x.status === 401 ? 'That key was not accepted. Copy it again from GitHub.' : (x.message || 'Could not connect.');
      btn.disabled = false; btn.textContent = 'Connect';
    }
  };
  if (fromQR) f.requestSubmit();
}
