// Small helpers for the buttons, readouts and messages on top of the game.
export const $ = id => document.getElementById(id);
const screens = ['home', 'zombies', 'versus', 'join', 'lobby', 'scan', 'hud'], sheets = ['cards', 'paused', 'over', 'wait'];
export const show = id => { screens.forEach(s => { $(s).hidden = s !== id; }); sheets.forEach(s => { $(s).hidden = true; }); };
export const sheet = (id, on = true) => { $(id).hidden = !on; };
export const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
let toastT; export const toast = (msg, ms = 3500) => { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); };
let bigT; export const big = (msg, sub = '', ms = 2600) => { const b = $('big'); b.replaceChildren(msg, el('small', sub)); b.classList.add('on'); clearTimeout(bigT); if (ms) bigT = setTimeout(() => b.classList.remove('on'), ms); };
export const bigOff = () => $('big').classList.remove('on');
export const feed = msg => { const d = el('div', msg); $('feed').prepend(d); setTimeout(() => d.remove(), 4000); while ($('feed').children.length > 4) $('feed').lastChild.remove(); };
export const headline = (a, b) => { const [x, y] = $('headline').children; if (x.textContent !== a) x.textContent = a; if (y.textContent !== b) y.textContent = b; };
export const vitals = (hp, max, ammo, mag, loading) => { $('hp').firstElementChild.style.transform = `scaleX(${Math.max(0, hp / max)})`; $('hp').classList.toggle('low', hp < max * .35); $('hpNum').textContent = Math.ceil(hp); const a = $('ammo'), k = loading ? 'r' : ammo + '/' + mag; if (a.dataset.k !== k) { a.dataset.k = k; a.replaceChildren(loading ? 'Reload' : String(ammo), el('small', loading ? '' : ' / ' + mag)); } };
export const scores = rows => { const k = JSON.stringify(rows); if ($('score').dataset.k === k) return; $('score').dataset.k = k; $('score').replaceChildren(...rows.map(r => el('div', r.text, r.me ? 'me' : ''))); };
let markT; export const hitmark = kind => { const h = $('hitmark'); h.className = kind || ''; h.style.opacity = 1; clearTimeout(markT); markT = setTimeout(() => { h.style.opacity = 0; }, kind === 'kill' ? 240 : 110); };
let hurtA = 0; export const hurt = v => { hurtA = Math.min(1, hurtA + v); };
export const fadeHurt = (dt, base) => { hurtA = Math.max(0, hurtA - dt * 1.4); $('hurt').style.opacity = Math.max(hurtA, base).toFixed(2); };
export const ranks = rows => $('ranks').replaceChildren(...rows.map(([a, b]) => { const li = el('li'); li.append(el('span', a), el('span', b)); return li; }));

/** Fire, aim, reload, swap and board-up buttons (plus mouse and keys on a computer). */
export function controls() {
  const c = { fire: false, aim: false, fix: false, reload: null, swap: null };
  const hold = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* fine */ } b.classList.add('on'); on(); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { b.classList.remove('on'); off?.(); }); };
  hold('fire', () => { c.fire = true; }, () => { c.fire = false; }); hold('fix', () => { c.fix = true; }, () => { c.fix = false; }); hold('reload', () => c.reload?.()); hold('swap', () => c.swap?.());
  const setAim = v => { c.aim = v; $('aim').classList.toggle('on', v); }; c.setAim = setAim;
  $('aim').addEventListener('pointerdown', e => { e.preventDefault(); setAim(!c.aim); });
  addEventListener('keydown', e => { if (e.repeat || e.target.tagName === 'INPUT') return; if (e.code === 'Space') { c.fire = true; e.preventDefault(); } if (e.key === 'r') c.reload?.(); if (e.key === 'q') c.swap?.(); if (e.key === 'f') setAim(!c.aim); if (e.key === 'e') c.fix = true; });
  addEventListener('keyup', e => { if (e.code === 'Space') c.fire = false; if (e.key === 'e') c.fix = false; });
  addEventListener('contextmenu', e => e.preventDefault()); addEventListener('blur', () => { c.fire = c.fix = false; });
  c.reset = () => { c.fire = c.fix = false; setAim(false); };
  return c;
}
