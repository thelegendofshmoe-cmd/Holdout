// All sounds are made on the spot, so there are no audio files to load.
let ac, out, noiseBuf;

/** Phones only allow sound after a tap, so call this from a button. */
export function unlock() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    const squash = ac.createDynamicsCompressor();
    out = ac.createGain(); out.gain.value = .8;
    out.connect(squash).connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state !== 'running') ac.resume().catch(() => {});
}

/** Where a sound comes from: angle in radians (0 = ahead, + = right) and metres away. */
function place(at) {
  if (!at) return out;
  const g = ac.createGain(), p = ac.createStereoPanner?.();
  g.gain.value = 1 / (1 + at.d * .45);
  if (!p) { g.connect(out); return g; }
  p.pan.value = Math.sin(at.a) * .9;
  // Behind you sounds duller, which helps you know which way to turn.
  const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.cos(at.a) < 0 ? 900 : 9000;
  g.connect(f).connect(p).connect(out);
  return g;
}
function noise(to, t, len, gain, type, f0, f1 = f0, q = .8) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.loop = true;
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0008, t + len);
  s.connect(f).connect(g).connect(to); s.start(t, Math.random() * .8); s.stop(t + len + .02);
}
function tone(to, t, len, gain, type, f0, f1 = f0) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + len);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0008, t + len);
  o.connect(g).connect(to); o.start(t); o.stop(t + len + .02);
}
const bank = {
  pistol(o, t) { noise(o, t, .16, .8, 'lowpass', 5200, 500); tone(o, t, .13, .7, 'triangle', 210, 50); },
  carbine(o, t) { noise(o, t, .13, .75, 'lowpass', 6500, 700); tone(o, t, .1, .6, 'triangle', 170, 45); },
  shotgun(o, t) { noise(o, t, .42, 1.1, 'lowpass', 3800, 180); tone(o, t, .3, 1, 'triangle', 130, 30); noise(o, t + .42, .06, .25, 'bandpass', 1900); noise(o, t + .56, .06, .25, 'bandpass', 2500); },
  marksman(o, t) { noise(o, t, .55, 1.1, 'lowpass', 7000, 160); tone(o, t, .25, .9, 'triangle', 190, 32); },
  empty(o, t) { noise(o, t, .03, .3, 'bandpass', 3200, 3200, 3); },
  reload(o, t) { noise(o, t + .1, .05, .35, 'bandpass', 1800, 1500, 3); noise(o, t + .5, .06, .4, 'bandpass', 1300, 1700, 3); },
  loaded(o, t) { noise(o, t, .04, .4, 'bandpass', 2600, 2200, 3); noise(o, t + .08, .05, .4, 'bandpass', 1600, 1500, 3); },
  tick(o, t) { tone(o, t, .05, .28, 'square', 1900, 1500); },
  head(o, t) { tone(o, t, .09, .3, 'square', 2600, 2100); tone(o, t + .06, .12, .25, 'sine', 3300, 3000); },
  kill(o, t) { tone(o, t, .09, .32, 'square', 1300, 900); noise(o, t, .16, .4, 'lowpass', 900, 200); },
  board(o, t) { noise(o, t, .1, .9, 'bandpass', 900, 350, 1.2); noise(o, t + .07, .16, .6, 'bandpass', 1700, 500, 1.5); },
  nail(o, t) { noise(o, t, .05, .6, 'bandpass', 2200, 1500, 2); tone(o, t, .07, .35, 'square', 420, 190); },
  bite(o, t) { noise(o, t, .22, 1, 'lowpass', 900, 120); tone(o, t, .2, .7, 'sawtooth', 120, 45); },
  whizz(o, t) { noise(o, t, .2, .7, 'bandpass', 4200, 900, 5); },
  struck(o, t) { noise(o, t, .12, 1, 'lowpass', 1400, 200); tone(o, t, .16, .7, 'sine', 160, 50); },
  shield(o, t) { tone(o, t, .2, .3, 'sine', 900, 1500); },
  down(o, t) { tone(o, t, .9, .6, 'sawtooth', 210, 40); noise(o, t, .6, .5, 'lowpass', 700, 90); },
  back(o, t) { [330, 440, 660].forEach((f, i) => tone(o, t + i * .09, .25, .3, 'triangle', f)); },
  wave(o, t) { [98, 104, 147].forEach(f => tone(o, t, 1.9, .25, 'sawtooth', f, f * .97)); noise(o, t, 1.6, .3, 'lowpass', 300, 80); },
  clear(o, t) { [262, 330, 392].forEach((f, i) => tone(o, t + i * .13, .5, .28, 'triangle', f)); },
  mark(o, t) { tone(o, t, .08, .3, 'sine', 700, 950); },
  groan(o, t) {
    const len = .7 + Math.random() * .7, base = 62 + Math.random() * 45;
    const v = ac.createOscillator(), wob = ac.createOscillator(), wg = ac.createGain(), g = ac.createGain();
    v.type = 'sawtooth'; v.frequency.setValueAtTime(base, t); v.frequency.linearRampToValueAtTime(base * (.6 + Math.random() * .7), t + len);
    wob.frequency.value = 17 + Math.random() * 14; wg.gain.value = 13; wob.connect(wg).connect(v.frequency);
    g.gain.setValueAtTime(.001, t); g.gain.linearRampToValueAtTime(.7, t + .15); g.gain.exponentialRampToValueAtTime(.001, t + len);
    for (const f of [420 + Math.random() * 250, 1050]) { const b = ac.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 4; b.frequency.value = f; v.connect(b).connect(g); }
    noise(g, t, len, .18, 'bandpass', 700, 400, 2);
    g.connect(o); v.start(t); wob.start(t); v.stop(t + len); wob.stop(t + len);
  },
};
export function play(name, at) {
  if (!ac || ac.state !== 'running' || !bank[name]) return;
  bank[name](place(at), ac.currentTime + .001);
}
export function buzz(pattern) { try { navigator.vibrate?.(pattern); } catch { /* not on this phone */ } }
