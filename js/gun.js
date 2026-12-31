// The weapon in your hands: models, recoil, sway, aiming and reloading.
// It is drawn last with a fresh depth buffer so it never pokes into walls.
import * as T from '../vendor/three.min.js';
import { flash } from './paint.js';

const M = {
  steel: [0x3b3f45, .45, .75], dark: [0x1d1f22, .6, .5], tan: [0x9a7d57, .8, .05], olive: [0x565d3d, .85, .05], wood: [0x7d4a26, .65, .05],
  glove: [0x2c2a28, .95, 0], strap: [0xb23a22, .8, 0], sleeve: [0x4d5240, 1, 0], glass: [0xff5a36, .2, .1], brass: [0xc99a3a, .35, .8],
};
const mats = {};
const mat = n => mats[n] || (mats[n] = Object.assign(new T.MeshStandardMaterial({ color: M[n][0], roughness: M[n][1], metalness: M[n][2] }), { transparent: true }));

// Guns point along -z. Units are metres. y = 0 is the barrel line.
const box = (g, m, w, h, d, x, y, z, rx = 0) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), mat(m)); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o; };
const tube = (g, m, r, l, x, y, z, r2 = r, sides = 14) => { const o = new T.Mesh(new T.CylinderGeometry(r2, r, l, sides), mat(m)); o.rotation.x = -Math.PI / 2; o.position.set(x, y, z); g.add(o); return o; };
const slab = (g, m, pts, w, x = 0, bevel = .003) => { // side profile (z forward is negative) pulled out to a width
  const s = new T.Shape(pts.map(([z, y]) => new T.Vector2(z, y))), e = new T.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 });
  e.translate(0, 0, -w / 2); e.rotateY(-Math.PI / 2); e.scale(-1, 1, 1); e.scale(-1, 1, 1);
  const o = new T.Mesh(e, mat(m)); o.position.x = x; g.add(o); return o;
};
const rail = (g, z0, z1, y, w = .02) => { for (let z = z0; z < z1; z += .013) box(g, 'dark', w, .005, .007, 0, y, z); };

function hand(g, x, y, z, side, support) {
  const h = new T.Group(); h.position.set(x, y, z); g.add(h);
  const palm = box(h, 'glove', .045, .075, .062, 0, 0, 0, support ? 0 : .25); palm.geometry = new T.CapsuleGeometry(.028, .045, 4, 10); if (support) palm.rotation.z = 1.2;
  for (let i = 0; i < 4; i++) {
    const f = new T.Mesh(new T.CapsuleGeometry(.0105, .034, 3, 8), mat('glove'));
    if (support) { f.position.set(side * .032, .022, -.032 + i * .021); f.rotation.z = side * .25; }
    else { f.position.set(-side * .012, .026 - i * .0195, -.036); f.rotation.z = Math.PI / 2; if (!i) { f.position.set(side * .006, .036, -.048); f.rotation.set(1.3, 0, 0); } }
    h.add(f);
  }
  const th = new T.Mesh(new T.CapsuleGeometry(.0115, .034, 3, 8), mat('glove')); th.position.set(support ? -side * .03 : -side * .024, .03, support ? .0 : -.004); th.rotation.set(support ? .3 : 1.1, 0, support ? -side * .3 : 0); h.add(th);
  const arm = new T.Group(); arm.position.set(0, -.02, .02); arm.rotation.set(support ? .75 : .5, side * (support ? .5 : .22), 0); h.add(arm);
  tube(arm, 'strap', .031, .024, 0, 0, .036, .03); tube(arm, 'sleeve', .05, .34, 0, 0, .21, .034);
  return h;
}

const build = {
  pistol(g) {
    slab(g, 'steel', [[-.135, -.012], [.055, -.012], [.062, .014], [.05, .019], [-.135, .019]], .024);
    for (let i = 0; i < 5; i++) box(g, 'dark', .0275, .022, .003, 0, .004, .02 + i * .007);
    slab(g, 'dark', [[-.12, -.014], [.05, -.014], [.052, -.028], [-.01, -.032], [-.05, -.028], [-.12, -.026]], .022);
    slab(g, 'dark', [[.0, -.028], [.048, -.028], [.072, -.122], [.022, -.128]], .024);
    box(g, 'dark', .008, .003, .045, 0, -.056, -.022); box(g, 'dark', .008, .026, .003, 0, -.043, -.045);
    tube(g, 'dark', .0055, .012, 0, .005, -.14);
    box(g, 'dark', .004, .008, .005, 0, .025, -.128); box(g, 'glass', .003, .003, .001, 0, .026, -.125);
    for (const s of [-1, 1]) box(g, 'dark', .005, .008, .006, s * .006, .025, .046);
    const mag = box(g, 'steel', .018, .07, .03, 0, -.095, .043, .25);
    hand(g, .002, -.075, .042, 1); const left = hand(g, -.022, -.09, .02, -1, true);
    return { sight: .03, muzzle: -.15, mag, left, at: [0, 0, -.04], size: 1.08 };
  },
  carbine(g) {
    slab(g, 'dark', [[-.13, -.03], [.1, -.03], [.115, .0], [.1, .028], [-.13, .028]], .034);
    slab(g, 'tan', [[-.37, -.024], [-.13, -.03], [-.13, .026], [-.37, .024]], .036);
    for (let i = 0; i < 6; i++) box(g, 'dark', .043, .008, .02, 0, 0, -.35 + i * .038);
    tube(g, 'steel', .008, .16, 0, 0, -.44); tube(g, 'dark', .013, .055, 0, 0, -.53, .012, 8); for (const z of [-.545, -.53, -.515]) box(g, 'steel', .028, .004, .005, 0, 0, z);
    rail(g, -.36, .09, .031);
    slab(g, 'tan', [[.115, .02], [.29, .016], [.3, -.09], [.27, -.092], [.2, -.03], [.115, -.022]], .028); box(g, 'dark', .032, .11, .012, 0, -.036, .303);
    slab(g, 'tan', [[.045, -.03], [.085, -.03], [.115, -.115], [.075, -.12]], .026);
    box(g, 'dark', .008, .003, .06, 0, -.066, .012); box(g, 'dark', .04, .012, .03, 0, .004, -.02);
    const mag = slab(g, 'steel', [[-.06, -.03], [-.012, -.03], [-.03, -.15], [-.078, -.142]], .02);
    box(g, 'dark', .03, .012, .06, 0, .04, -.03); for (const s of [-1, 1]) box(g, 'dark', .004, .04, .045, s * .017, .062, -.03); box(g, 'dark', .038, .005, .05, 0, .083, -.03);
    const dot = box(g, 'glass', .0022, .0022, .001, 0, .063, -.04); dot.material = new T.MeshBasicMaterial({ color: 0xff4a30, transparent: true });
    hand(g, .002, -.078, .082, 1); const left = hand(g, -.004, -.045, -.24, -1, true);
    return { sight: .063, muzzle: -.56, mag, left, at: [0, 0, .06], size: 1 };
  },
  shotgun(g) {
    slab(g, 'steel', [[-.1, -.032], [.1, -.034], [.12, -.005], [.1, .026], [-.1, .026]], .034);
    tube(g, 'steel', .012, .46, 0, .012, -.32); tube(g, 'dark', .0105, .38, 0, -.014, -.28); tube(g, 'steel', .013, .02, 0, -.014, -.475);
    const pump = new T.Group(); g.add(pump); tube(pump, 'wood', .022, .15, 0, -.012, -.27, .021, 10); for (let i = 0; i < 6; i++) tube(pump, 'dark', .0232, .005, 0, -.012, -.33 + i * .023, .0232, 10);
    slab(g, 'wood', [[.11, .012], [.16, -.012], [.34, -.02], [.345, -.13], [.3, -.128], [.17, -.052], [.12, -.075], [.095, -.034]], .03, 0, .006); box(g, 'dark', .034, .115, .014, 0, -.075, .35);
    box(g, 'dark', .008, .003, .06, 0, -.066, .04); box(g, 'brass', .036, .01, .05, 0, .004, .0);
    for (let i = 0; i < 4; i++) { tube(g, 'strap', .0085, .04, .026, .004 - i * .0, -.06 + i * .02 + .1, .0085, 8).rotation.x = 0; }
    box(g, 'brass', .005, .008, .005, 0, .028, -.535);
    hand(g, .002, -.05, .13, 1); const left = hand(pump, -.004, -.045, -.27, -1, true);
    return { sight: .034, muzzle: -.56, mag: null, pump, left, at: [0, 0, .09], size: 1 };
  },
  marksman(g) {
    slab(g, 'olive', [[-.36, -.026], [-.1, -.036], [.08, -.036], [.13, -.03], [.31, -.036], [.325, -.115], [.28, -.118], [.2, -.062], [.14, -.12], [.1, -.115], [.09, -.036], [.31, .012], [.1, .014], [-.36, .006]].filter((_, i) => i !== 10), .032);
    tube(g, 'steel', .0115, .5, 0, .012, -.42, .009); tube(g, 'dark', .017, .07, 0, .012, -.7, .016, 8);
    slab(g, 'dark', [[-.12, .004], [.1, .004], [.1, .03], [-.12, .03]], .028);
    tube(g, 'dark', .0165, .2, 0, .068, -.02); tube(g, 'dark', .0165, .05, 0, .068, -.14, .026); tube(g, 'dark', .024, .06, 0, .068, -.19, .026); tube(g, 'dark', .02, .045, 0, .068, .1, .022);
    const lens = new T.Mesh(new T.CircleGeometry(.018, 20), mat('glass')); lens.position.set(0, .068, .123); g.add(lens);
    box(g, 'dark', .012, .03, .02, 0, .044, -.07); box(g, 'dark', .012, .03, .02, 0, .044, .05); tube(g, 'steel', .009, .03, 0, .095, -.02).rotation.x = 0;
    const bolt = tube(g, 'steel', .005, .045, .036, .012, .07); bolt.rotation.set(0, 0, 1.2); box(g, 'steel', .016, .016, .016, .06, .002, .07);
    const mag = box(g, 'dark', .024, .05, .065, 0, -.055, -.03); box(g, 'dark', .008, .003, .05, 0, -.068, .055);
    hand(g, .002, -.07, .11, 1); const left = hand(g, -.004, -.05, -.24, -1, true);
    return { sight: .068, muzzle: -.74, mag, left, at: [0, 0, .06], size: .95, scoped: true };
  },
};

export class Gun extends T.Group {
  constructor() {
    super();
    this.models = {};
    this.hold = new T.Group(); this.add(this.hold);
    const wipe = new T.Mesh(new T.PlaneGeometry(.001, .001), new T.MeshBasicMaterial({ transparent: true, colorWrite: false, depthWrite: false }));
    wipe.frustumCulled = false; wipe.renderOrder = 900; wipe.onBeforeRender = r => r.clearDepth(); this.add(wipe);
    this.spark = new T.Mesh(new T.PlaneGeometry(.3, .3), new T.MeshBasicMaterial({ map: flash(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 })); this.spark.renderOrder = 1001; this.hold.add(this.spark);
    this.light = new T.PointLight(0xffa04a, 0, 7, 1.4); this.light.position.set(0, 0, -.7); this.add(this.light);
    this.recoil = 0; this.lift = 0; this.kickV = 0; this.aim = 0; this.sway = new T.Vector2(); this.swap = 1; this.re = 0; this.last = null; this.v = new T.Vector3();
    this.use('pistol');
  }
  use(id) {
    if (this.kind === id) return;
    if (!this.models[id]) {
      const g = new T.Group(), info = build[id](g); g.userData = info; g.scale.setScalar(info.size);
      if (info.mag) info.magHome = info.mag.position.clone(); info.leftHome = info.left.position.clone();
      g.traverse(o => { o.renderOrder = 1000; o.frustumCulled = false; });
      this.models[id] = g; this.hold.add(g);
    }
    for (const k in this.models) this.models[k].visible = k === id;
    this.kind = id; this.swap = 0;
  }
  fire(kick = 1) { this.recoil += kick; this.lift += kick; this.spark.material.opacity = 1; this.spark.rotation.z = Math.random() * 6.3; this.spark.scale.setScalar(.75 + Math.random() * .5 * kick); this.light.intensity = 5; this.shotAt = 0; }
  /** `re` is reload progress 0..1 (or 0 when not reloading); `aiming` is true while the aim button is on. */
  update(dt, camera, aiming, re, now) {
    const g = this.models[this.kind], info = g.userData, ease = (k, to, s) => k + (to - k) * Math.min(1, dt * s);
    this.aim = ease(this.aim, aiming && !re ? 1 : 0, 13); this.swap = Math.min(1, this.swap + dt * 4);
    this.recoil = ease(this.recoil, 0, 13); this.lift = ease(this.lift, 0, 9);
    this.shotAt = (this.shotAt ?? 9) + dt;
    this.spark.material.opacity = Math.max(0, this.spark.material.opacity - dt * 17); this.light.intensity = Math.max(0, this.light.intensity - dt * 70);
    // Follow the phone a moment late, which makes the gun feel heavy.
    camera.getWorldDirection(this.v); const yaw = Math.atan2(this.v.x, this.v.z), pitch = Math.asin(Math.max(-1, Math.min(1, this.v.y)));
    if (this.last) { let dy = yaw - this.last[0]; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const cl = v => Math.max(-.09, Math.min(.09, v)); this.sway.x = ease(this.sway.x + cl(dy) * .55, 0, 8); this.sway.y = ease(this.sway.y + cl(pitch - this.last[1]) * .55, 0, 8); }
    this.last = [yaw, pitch];
    // Sit in the lower right whatever the shape of the screen.
    const e = camera.projectionMatrix.elements, d = .46, halfW = d / e[0] * (camera.zoomed || 1), halfH = d / e[5] * (camera.zoomed || 1), size = Math.min(1, .5 + halfW * 1.75) ;
    const hx = Math.min(halfH * .59, halfW * .5), hy = -Math.min(.24, halfH * .43), a = this.aim, calm = 1 - a * .85;
    const bob = Math.sin(now * 1.6) * .0022 * calm, breathe = Math.cos(now * .8) * .0016 * calm;
    const rd = re ? Math.sin(Math.min(1, re * 1.0) * Math.PI) : 0, sw = (1 - this.swap) ** 2;
    this.scale.setScalar(1 / (camera.zoomed || 1)); this.scale.z = 1;
    const h = this.hold; h.scale.setScalar(size + (1 - size) * 0);
    h.position.set(hx * (1 - a) + breathe + this.sway.x * .32 * calm, (hy * (1 - a) - info.sight * info.size * size * a) + bob - this.sway.y * .22 * calm - rd * .05 - sw * .25, -d + .02 + this.recoil * .035 * (1 - a * .4) - a * .1);
    h.rotation.set(this.lift * .055 * (1 - a * .55) - this.sway.y * .35 * calm + rd * .42 - sw * .9, .045 * (1 - a) + this.sway.x * .5 * calm + rd * .28, -this.sway.x * .7 * calm - rd * .55);
    this.spark.position.set(0, .004, (info.muzzle - .05) * info.size);
    // Hide a scoped gun while looking through its scope.
    g.visible = !(info.scoped && a > .82);
    const pull = re > .12 && re < .72 ? Math.sin((re - .12) / .6 * Math.PI) : 0;
    if (info.mag) { info.mag.position.copy(info.magHome); info.mag.position.y -= pull * .16; info.mag.visible = !(re > .34 && re < .5); info.left.position.copy(info.leftHome); if (pull) { info.left.position.lerp(new T.Vector3(info.magHome.x - .01, info.leftHome.y - .06 - pull * .14, info.magHome.z), Math.min(1, pull * 2)); } }
    if (info.pump) { const s = this.shotAt - .38, k = re ? Math.abs(Math.sin(re * Math.PI * 4)) : s > 0 && s < .36 ? Math.sin(s / .36 * Math.PI) : 0; info.pump.position.z = k * .07; }
  }
}
