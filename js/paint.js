// Textures drawn in code, plus a repeatable random so every phone draws the same cracks.
import * as T from '../vendor/three.min.js';

export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const keep = {};
const once = (k, make) => keep[k] || (keep[k] = make());

/** Damp, grime, cracks and scratches laid over the real wall. 1 tile = 2.6 m. */
export const grime = solid => once('grime' + solid, () => {
  const t = canvas(1024, 1024, (g, w, h) => {
    const r = rng(11);
    if (solid) { g.fillStyle = '#6e3a30'; g.fillRect(0, 0, w, h); }
    const wrap = (x, f) => { for (const o of [-w, 0, w]) { g.save(); g.translate(x + o, 0); f(); g.restore(); } };
    let gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(18,8,8,.62)'); gr.addColorStop(.35, 'rgba(22,10,9,.2)'); gr.addColorStop(.72, 'rgba(22,12,9,.25)'); gr.addColorStop(1, 'rgba(10,5,5,.8)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { // damp blooms
      const x = r() * w, y = r() * h, s = 40 + r() * 150, a = .05 + r() * .13, c = r() < .5 ? '14,8,6' : '92,44,24';
      wrap(x, () => { const q = g.createRadialGradient(0, y, 0, 0, y, s); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(.7, `rgba(${c},${a * .7})`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(-s, y - s, s * 2, s * 2); });
    }
    for (let i = 0; i < 46; i++) { // drips
      const x = r() * w, y = r() * h * .5, l = 80 + r() * 420, b = 2 + r() * 7;
      wrap(x, () => { const q = g.createLinearGradient(0, y, 0, y + l); q.addColorStop(0, 'rgba(20,9,7,0)'); q.addColorStop(.25, 'rgba(20,9,7,.26)'); q.addColorStop(1, 'rgba(20,9,7,0)'); g.fillStyle = q; g.beginPath(); g.ellipse(0, y + l / 2, b, l / 2, 0, 0, 7); g.fill(); });
    }
    g.lineCap = 'round';
    for (let i = 0; i < 9; i++) { // cracks that branch
      const x0 = r() * w; let st = [[0, r() * h, r() * 6.28, 5]];
      const segs = [];
      while (st.length && segs.length < 90) { let [x, y, a, b] = st.pop(); for (let k = 0; k < 9 && b > .6; k++) { const nx = x + Math.cos(a) * 24, ny = y + Math.sin(a) * 24; segs.push([x, y, nx, ny, b]); x = nx; y = ny; a += (r() - .5) * 1.3; b *= .86; if (r() < .25) st.push([x, y, a + (r() < .5 ? 1 : -1), b * .8]); } }
      wrap(x0, () => { for (const [a, b, c, d, e] of segs) { g.strokeStyle = 'rgba(8,4,4,.85)'; g.lineWidth = e; g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); g.strokeStyle = 'rgba(255,225,200,.14)'; g.lineWidth = 1; g.beginPath(); g.moveTo(a + e, b + 1); g.lineTo(c + e, d + 1); g.stroke(); } });
    }
    for (let i = 0; i < 5; i++) { // claw marks
      const x = r() * w, y = 200 + r() * 500, a = -.5 + r();
      wrap(x, () => { g.translate(0, y); g.rotate(a); for (let k = 0; k < 4; k++) { g.fillStyle = 'rgba(8,3,3,.8)'; g.beginPath(); g.ellipse(k * 24, Math.abs(k - 1.5) * 12, 4.5, 90 - Math.abs(k - 1.5) * 16, .08, 0, 7); g.fill(); } });
    }
    if (!solid) { // fade out toward the real ceiling
      g.globalCompositeOperation = 'destination-out';
      const q = g.createLinearGradient(0, 0, 0, h * .3); q.addColorStop(0, 'rgba(0,0,0,1)'); q.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = q; g.fillRect(0, 0, w, h * .3); g.globalCompositeOperation = 'source-over';
    }
  });
  t.wrapS = T.RepeatWrapping; t.wrapT = T.ClampToEdgeWrapping;
  return t;
});

/** The burning street seen through an opening. */
export const street = () => once('street', () => canvas(1024, 512, (g, w, h) => {
  const r = rng(5), q = g.createLinearGradient(0, 0, 0, h);
  q.addColorStop(0, '#1c0a12'); q.addColorStop(.3, '#5a1a18'); q.addColorStop(.52, '#d4542a'); q.addColorStop(.6, '#ffb066'); q.addColorStop(.62, '#7a2c18'); q.addColorStop(1, '#1a0b0a');
  g.fillStyle = q; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) { const x = r() * w, y = h * (.2 + r() * .32), s = 50 + r() * 130, c = g.createRadialGradient(x, y, 0, x, y, s); c.addColorStop(0, 'rgba(40,14,16,.35)'); c.addColorStop(1, 'rgba(40,14,16,0)'); g.fillStyle = c; g.fillRect(x - s, y - s, s * 2, s * 2); }
  for (const [c, lift, n] of [['#6e2a1c', .15, 16], ['#26100f', .08, 13]]) {
    g.fillStyle = c; let x = 0;
    while (x < w) { const b = 30 + r() * (w / n), t = h * (.6 - lift * (.4 + r() * .8)); g.beginPath(); g.moveTo(x, h * .63); g.lineTo(x, t + r() * 24); if (r() < .5) g.lineTo(x + b * .4, t - r() * 20); g.lineTo(x + b, t + r() * 24); g.lineTo(x + b, h * .63); g.fill();
      for (let k = 0; k < 5; k++) if (r() < .5) { g.fillStyle = r() < .5 ? '#ff9a4a' : '#8a3018'; g.fillRect(x + r() * b * .8, t + 26 + r() * 60, 5, 8); g.fillStyle = c; } x += b + r() * 10; }
  }
}));

export const wood = () => once('wood', () => canvas(512, 96, (g, w, h) => {
  const r = rng(3); g.fillStyle = '#a87443'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 80; i++) { g.strokeStyle = `rgba(${r() < .6 ? '60,32,14' : '214,164,108'},${.1 + r() * .28})`; g.lineWidth = 1 + r() * 2.5; const y = r() * h, a = r() * 9; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * .3, y + a, w * .6, y - a, w, y + r() * 5); g.stroke(); }
  for (let i = 0; i < 3; i++) { const x = r() * w, y = 20 + r() * 56; for (let k = 5; k; k--) { g.fillStyle = `rgba(50,24,10,${.18})`; g.beginPath(); g.ellipse(x, y, k * 5, k * 2.4, 0, 0, 7); g.fill(); } }
  g.fillStyle = 'rgba(30,14,6,.55)'; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 6, w, 6);
}));
export const brick = () => once('brick', () => { const t = canvas(256, 256, (g, w, h) => {
  const r = rng(9); g.fillStyle = '#4a3a34'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < 8; y++) for (let x = -1; x < 4; x++) { const k = 90 + r() * 60; g.fillStyle = `rgb(${k + 18},${k * .66},${k * .5})`; g.fillRect(x * 64 + (y % 2) * 32 + 2, y * 32 + 2, 59, 27); }
}); t.wrapS = t.wrapT = T.RepeatWrapping; return t; });

export const glow = (name, inner, outer) => once('glow' + name, () => canvas(128, 128, g => {
  const q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, inner); q.addColorStop(1, outer); g.fillStyle = q; g.fillRect(0, 0, 128, 128);
}));
export const flash = () => once('flash', () => canvas(256, 256, g => {
  const r = rng(21); g.translate(128, 128);
  for (let i = 0; i < 11; i++) { const l = 60 + r() * 66; g.rotate(6.283 / 11 + (r() - .5) * .2); const q = g.createLinearGradient(0, 0, l, 0); q.addColorStop(0, 'rgba(255,244,200,1)'); q.addColorStop(.4, 'rgba(255,176,74,.85)'); q.addColorStop(1, 'rgba(255,80,20,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, -13); g.quadraticCurveTo(l * .5, -9, l, 0); g.quadraticCurveTo(l * .5, 9, 0, 13); g.fill(); }
  const q = g.createRadialGradient(0, 0, 0, 0, 0, 58); q.addColorStop(0, 'rgba(255,255,240,1)'); q.addColorStop(1, 'rgba(255,190,90,0)'); g.fillStyle = q; g.fillRect(-60, -60, 120, 120);
}));
