// Draws the zombies. Each one is built from simple shapes on joints, so it can shuffle,
// tear at planks, climb, swing and fall over without any animation files.
import * as T from '../vendor/three.min.js';
import { KINDS } from './horde.js';
import { rng, glow } from './paint.js';

const geo = {};
function lump(key, top, bottom, h, seed = 1, rough = .012, flat = 1, sides = 9) { // uneven tapered limb hanging down from its joint
  return geo[key] || (geo[key] = (() => {
    const g = new T.CylinderGeometry(top, bottom, h, sides, 3), p = g.attributes.position, r = rng(seed * 77), seen = {};
    for (let i = 0; i < p.count; i++) {
      const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join();
      const j = seen[k] || (seen[k] = [r() - .5, r() - .5, r() - .5]);
      p.setXYZ(i, p.getX(i) + j[0] * rough * 2, p.getY(i) + j[1] * rough, (p.getZ(i) + j[2] * rough * 2) * flat);
    }
    g.translate(0, -h / 2, 0); return g.toNonIndexed().computeVertexNormals() || g;
  })());
}
const solid = c => new T.MeshLambertMaterial({ color: c, flatShading: true });
const SKIN = [0x8b9a6c, 0x9aa083, 0x7c8f74, 0xa39a7a];
const TOPS = { walker: [0x5a6f86, 0x8d5a4a, 0xb9ac8c, 0x4f5f4a, 0x7c6a8a], runner: [0xa8322a, 0x3f6f73], brute: [0xd98a1e] };
const LEGS = [0x3c4454, 0x4a3d33, 0x2f3330];
const mats = {};
const mat = c => mats[c] || (mats[c] = solid(c));
const EYE = new T.MeshBasicMaterial({ color: 0xffe98a }), DARK = mat(0x2a1210), TEETH = mat(0xd9cfae), GORE = mat(0x5c1f1a);

class Body extends T.Group {
  constructor(id, kind) {
    super();
    const r = rng(id * 31 + 7), pick = a => a[Math.floor(r() * a.length)];
    const wide = kind === 'brute' ? 1.32 : kind === 'runner' ? .86 : 1;
    const skin = mat(pick(SKIN)), top = mat(pick(TOPS[kind])), legs = mat(pick(LEGS)), hair = mat(pick([0x2b2019, 0x4b3a28, 0x6e6a60]));
    this.r = r() * 9; this.kind = kind; this.phase = r() * 6;
    const part = (parent, g, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); parent.add(o); return o; };
    const joint = (parent, x, y, z) => { const o = new T.Group(); o.position.set(x, y, z); parent.add(o); return o; };

    this.hips = joint(this, 0, .9, 0);
    part(this.hips, lump('hip', .155, .165, .2, 2, .01, .75), legs, 0, .09, 0).scale.x = wide;
    this.chest = joint(this.hips, 0, .06, 0);
    const torso = part(this.chest, lump('chest', .215, .16, .54, 3, .016, .62), top, 0, .53, 0); torso.scale.x = wide;
    part(this.chest, lump('rag', .17, .2, .15, 4, .035, .68), top, 0, .05, 0).scale.x = wide;
    part(this.chest, lump('neck', .058, .075, .13, 5), skin, 0, .62, .01);
    if (r() < .6) { const w = part(this.chest, new T.IcosahedronGeometry(.07, 0), GORE, (r() - .5) * .2, .2 + r() * .2, .1); w.scale.set(1.2, 1, .5); }
    if (kind === 'brute') for (const s of [-1, 1]) { part(this.chest, new T.BoxGeometry(.05, .5, .3), mat(0xe8e2c8), s * .12, .28, 0); }
    if (kind === 'runner') part(this.chest, lump('hood', .1, .14, .12, 8, .02), top, 0, .64, -.05);

    this.neck = joint(this.chest, 0, .6, .02);
    this.skull = joint(this.neck, 0, .02, 0);
    part(this.skull, lump('skull', .092, .083, .2, 6, .01, 1.12, 10), skin, 0, .23, 0);
    part(this.skull, lump('crown', .05, .098, .06, 7, .012, 1.12, 10), r() < .7 ? hair : skin, 0, .275, -.006);
    part(this.skull, new T.BoxGeometry(.145, .034, .035), skin, 0, .163, .092);
    for (const s of [-1, 1]) { part(this.skull, new T.SphereGeometry(.022, 8, 6), DARK, s * .037, .138, .086); part(this.skull, new T.SphereGeometry(.0085, 8, 6), EYE, s * .036, .136, .103); part(this.skull, new T.BoxGeometry(.02, .05, .035), skin, s * .098, .13, 0); }
    part(this.skull, new T.ConeGeometry(.018, .045, 4), skin, 0, .105, .102);
    part(this.skull, new T.BoxGeometry(.086, .05, .02), DARK, 0, .055, .086);
    part(this.skull, new T.BoxGeometry(.07, .012, .02), TEETH, 0, .076, .092);
    this.jaw = joint(this.skull, 0, .06, .01);
    part(this.jaw, new T.BoxGeometry(.105, .035, .1), skin, 0, -.035, .042); part(this.jaw, new T.BoxGeometry(.066, .012, .014), TEETH, 0, -.013, .084);

    this.arms = [-1, 1].map(s => {
      const up = joint(this.chest, s * (.225 * wide + .01), .49, 0);
      part(up, lump('sleeve', .075, .066, .2, 9, .014), top, 0, .03, 0).scale.x = wide;
      part(up, lump('upper', .05, .043, .3, 10), skin, 0, 0, 0).scale.set(wide, 1, wide);
      const low = joint(up, 0, -.29, 0);
      part(low, lump('fore', .045, .032, .27, 11), skin).scale.set(wide, 1, wide);
      const hand = joint(low, 0, -.27, 0);
      part(hand, new T.BoxGeometry(.075, .085, .032), skin, 0, -.04, 0);
      for (let i = 0; i < 4; i++) { const f = part(hand, lump('claw', .011, .006, .09, 12, .003, 1, 5), skin, -.028 + i * .019, -.075, 0); f.rotation.x = -.5; }
      part(hand, lump('claw', .011, .006, .09, 12, .003, 1, 5), skin, -s * .042, -.03, 0).rotation.set(-.4, 0, -s * .7);
      return { up, low, hand, s };
    });
    this.legs = [-1, 1].map(s => {
      const up = joint(this.hips, s * .09 * wide, -.05, 0);
      part(up, lump('thigh', .088, .066, .42, 13), legs).scale.set(wide, 1, wide);
      const low = joint(up, 0, -.41, 0);
      part(low, lump('shin', .064, .055, .3, 14, .014), legs).scale.set(wide, 1, wide);
      part(low, lump('ankle', .04, .036, .14, 15), skin, 0, -.27, 0);
      part(low, new T.BoxGeometry(.09, .06, .22), DARK, 0, -.41, .045);
      return { up, low, s };
    });
    const shade = new T.Mesh(new T.PlaneGeometry(.95, .8), new T.MeshBasicMaterial({ map: glow('shade', 'rgba(0,0,0,.62)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }));
    shade.rotation.x = -Math.PI / 2; shade.position.y = .01; this.shade = shade; this.add(shade);
    this.scale.setScalar(KINDS[kind].size);
    this.pain = 0; this.dead = 0;
  }
  /** Moves the joints for what the zombie is doing. `v` = metres walked per second. */
  pose(st, t, v, dt, now) {
    const run = this.kind === 'runner', brute = this.kind === 'brute';
    this.phase += v * dt * (run ? 4.6 : 6.4);
    const p = this.phase, go = Math.min(1, v * 2.2), limp = .5 + .5 * Math.sin(this.r);
    this.pain = Math.max(0, this.pain - dt * 4);
    this.legs.forEach(({ up, low, s }) => {
      const a = Math.sin(p + (s > 0 ? Math.PI : 0)), drag = s > 0 ? .55 + limp * .45 : 1;
      up.rotation.x = -a * (run ? .85 : .42) * go * drag - .06; low.rotation.x = Math.max(0, Math.cos(p + (s > 0 ? Math.PI : 0))) * (run ? 1.1 : .55) * go * drag + .1;
    });
    this.hips.position.y = .9 + Math.abs(Math.sin(p)) * .03 * go - (st === 'climb' ? .1 : 0);
    this.hips.rotation.z = Math.sin(p) * .07 * go;
    this.chest.rotation.set((run ? .42 : .17) + Math.sin(now * 1.7 + this.r) * .03 - this.pain * .5, Math.sin(p) * .12 * go, Math.sin(now * 1.1 + this.r) * .05);
    this.neck.rotation.set(-this.chest.rotation.x * .75 - this.pain * .4, Math.sin(now * .9 + this.r * 2) * .18, .16 * Math.sin(this.r * 3) + Math.sin(now * 2.3 + this.r) * .05);
    this.jaw.rotation.x = .25 + .22 * Math.sin(now * 3.1 + this.r);
    this.arms.forEach(({ up, low, hand, s }) => {
      const w = Math.sin(now * 2.2 + this.r + s) * .08;
      let ux = -1.22 + w + (s > 0 ? .16 : 0), uz = s * .1, lx = -.28 + w;
      if (run) { ux = -.75 + Math.sin(p + (s > 0 ? 0 : Math.PI)) * .7; lx = -1.1; }
      if (brute) { ux = -.42 + Math.sin(p + (s > 0 ? 0 : Math.PI)) * .3; uz = s * .3; lx = -.5; }
      if (st === 'tear') { const k = Math.sin(now * 6.5 + (s > 0 ? 0 : 2.6)); ux = -1.75 + k * .5; lx = -.55 - k * .4; }
      if (st === 'climb') { ux = -1.5; uz = s * .4; lx = -.2; }
      if (st === 'hit') {
        const up_ = Math.min(1, t / .4), dn = t > .45 ? Math.min(1, (t - .45) / .13) : 0, back = t > .8 ? Math.min(1, (t - .8) / .4) : 0;
        const a = -1.2 - up_ * 1.25 + dn * 1.7, k = a * (1 - back) + -1.2 * back; ux = k + (s > 0 ? .12 : 0); lx = -.55 + dn * .35; uz = s * -.08;
        this.chest.rotation.x += -.18 * up_ * (1 - dn) + dn * (1 - back) * .3; this.jaw.rotation.x = .6;
      }
      const q = Math.min(1, dt * 14);
      up.rotation.x += (ux - up.rotation.x) * q; up.rotation.z += (uz - up.rotation.z) * q; low.rotation.x += (lx - low.rotation.x) * q; hand.rotation.x = .35 + w;
    });
  }
}

/** Little bits flying off: sparks, dust, goo. One draw call for all of them. */
export class Bits extends T.Points {
  constructor(max = 260) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(max * 3).fill(-99), 3));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(max * 3), 3));
    super(g, new T.PointsMaterial({ size: .045, vertexColors: true, map: glow('bit', 'rgba(255,255,255,1)', 'rgba(255,255,255,0)'), alphaTest: .25, transparent: true, depthWrite: false }));
    this.frustumCulled = false; this.max = max; this.next = 0; this.list = [];
  }
  burst(at, color, n = 10, speed = 1.6, up = 1) {
    const c = new T.Color(color);
    for (let i = 0; i < n; i++) {
      const k = this.next = (this.next + 1) % this.max;
      this.list[k] = { x: at.x, y: at.y, z: at.z, vx: (Math.random() - .5) * speed * 2, vy: (Math.random() - .3) * speed + up, vz: (Math.random() - .5) * speed * 2, t: .35 + Math.random() * .5 };
      const s = .7 + Math.random() * .5; this.geometry.attributes.color.setXYZ(k, c.r * s, c.g * s, c.b * s);
    }
    this.geometry.attributes.color.needsUpdate = true;
  }
  update(dt) {
    const p = this.geometry.attributes.position; let any = false;
    this.list.forEach((b, k) => {
      if (!b || b.t <= -1) return;
      any = true; b.t -= dt; b.vy -= 7 * dt; b.x += b.vx * dt; b.y = Math.max(.01, b.y + b.vy * dt); b.z += b.vz * dt;
      if (b.t <= 0) { p.setXYZ(k, 0, -99, 0); b.t = -1; } else p.setXYZ(k, b.x, b.y, b.z);
    });
    if (any) p.needsUpdate = true;
  }
}

export class ZombieView extends T.Group {
  constructor() { super(); this.map = new Map(); this.fallen = []; }
  /** `list` is [{ id, kind, x, z, face, st, b, t }] from the game or the host's phone. */
  sync(list) {
    const live = new Set();
    for (const z of list) {
      live.add(z.id);
      let v = this.map.get(z.id);
      if (!v) { v = new Body(z.id, z.kind); v.position.set(z.x, 0, z.z); v.rotation.y = z.face; v.speed = 0; this.map.set(z.id, v); this.add(v); }
      v.want = z;
      if (v.st !== z.st) { v.st = z.st; v.t = z.t; }
    }
    for (const [id, v] of this.map) if (!live.has(id)) { this.map.delete(id); if (!v.dead) this.remove(v); }
  }
  flinch(id) { const v = this.map.get(id); if (v) v.pain = 1; }
  kill(id, head) {
    const v = this.map.get(id); if (!v) return;
    v.dead = .001; v.way = Math.random() < .75 ? -1 : 1; v.twist = (Math.random() - .5) * .9; if (head) v.skull.visible = false;
    this.map.delete(id); this.fallen.push(v);
  }
  update(dt, now) {
    for (const v of this.map.values()) {
      const w = v.want; if (!w) continue;
      const q = Math.min(1, dt * 9), dx = (w.x - v.position.x) * q, dz = (w.z - v.position.z) * q;
      v.position.x += dx; v.position.z += dz;
      const s = Math.hypot(dx, dz) / Math.max(dt, 1e-3); v.speed += (Math.min(2, s) - v.speed) * Math.min(1, dt * 6);
      let a = w.face - v.rotation.y; a = Math.atan2(Math.sin(a), Math.cos(a)); v.rotation.y += a * q;
      v.t += dt; v.pose(v.st, v.t, v.speed, dt, now);
    }
    this.fallen = this.fallen.filter(v => {
      v.dead += dt; const k = Math.min(1, v.dead / .55), e = k * k * (2.2 - 1.2 * k);
      v.shade.visible = v.dead < .5;
      v.rotation.order = 'YXZ'; v.rotation.x = v.way * e * 1.5; v.rotation.z = v.twist * e; v.position.y = Math.sin(k * Math.PI) * .05 + .1 * k;
      v.arms.forEach(m => { m.up.rotation.x += (-2.4 - m.up.rotation.x) * dt * 5; m.low.rotation.x *= 1 - dt * 4; }); v.legs.forEach(m => { m.low.rotation.x += (.5 - m.low.rotation.x) * dt * 6; });
      if (v.dead > 1.8) v.position.y = .1 - (v.dead - 1.8) * .5;
      if (v.dead > 3) { this.remove(v); return false; }
      return true;
    });
  }
}
