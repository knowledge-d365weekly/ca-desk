// Feedback button on every screen: saved as a GitHub issue for future versions.
import { gh, login } from '../gh.js';
import { modal, toast, esc } from '../util.js';

export function openFeedback(screen) {
  const KINDS = [['idea', '💡 Idea'], ['bug', "🐞 Something's wrong"], ['love', '❤️ Love it']];
  let kind = 'idea';
  const m = modal(`<h3>Help improve CA Desk</h3>
    <div class="chips" id="fk">${KINDS.map(([k, l]) => `<button class="chip ${k === kind ? 'on' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
    <label for="ftx">Tell us more</label><textarea id="ftx" placeholder="What would make this better?"></textarea>
    <p class="tiny mut">Attached automatically: screen “${esc(screen || '')}”, ${esc(location.hash || '')}</p>
    <div class="row-end"><button class="btn ghost" data-close>Cancel</button><button class="btn" id="fs">Send</button></div>`);
  m.el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { kind = b.dataset.k; m.el.querySelectorAll('[data-k]').forEach(x => x.classList.toggle('on', x === b)); });
  m.el.querySelector('#fs').onclick = async () => {
    const text = m.el.querySelector('#ftx').value.trim();
    if (!text) { toast('Write a line first'); return; }
    const btn = m.el.querySelector('#fs'); btn.disabled = true;
    try {
      const label = KINDS.find(k => k[0] === kind)[1];
      await gh.issue(`${label}: ${text.slice(0, 60)}`, `${text}\n\n---\nScreen: ${screen} (${location.hash})\nFrom: ${login()}\nDevice: ${navigator.userAgent}`, ['feedback', kind]);
      toast('Thanks! Saved for the next version.'); m.close();
    } catch (e) { btn.disabled = false; toast('Could not send: ' + e.message, { bad: true }); }
  };
}
