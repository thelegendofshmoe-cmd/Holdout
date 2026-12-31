// Turns a scanned room into the haunted version of itself: grimy walls, holes smashed
// through them, planks nailed over the holes and a burning street on the other side.
//
// The trick: each real wall gets an invisible sheet with a hole cut in it. The sheet hides
// everything behind it (so the camera picture shows), and the street and zombies are only
// visible through the hole.
import * as T from '../vendor/three.min.js';
import { walls, HOLE } from './room.js';
import { BOARDS } from './horde.js';
import { rng, grime, street, wood, brick, glow } from './paint.js';

const TALL = 7, SKIN = 2.6;

function edge(seed, grow = 0) { // ragged outline of a hole, centred on x = 0
  const r = rng(seed + 40), pts = [], n = 22, w = HOLE.w / 2 + .05, h = HOLE.h;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * i / n, j = (r() - .4) * .12 + grow * (.6 + r() * .8);
    const c = Math.cos(a), s = Math.sin(a), k = Math.pow(Math.abs(c) ** 4 + Math.abs(s) ** 4, -.25);
    pts.push(new T.Vector2(c * k * (w + j), Math.max(0, s * k * (h - .1 + j))));
  }
  pts[0].y = pts[n].y = 0;
  return pts;
}

export class RoomView extends T.Group {
  constructor(pts, breaches, { solid = false } = {}) {
    super();
    this.breaches = breaches;
    this.loose = [];
    const hide = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide });
    const skin = new T.MeshBasicMaterial({ map: grime(solid), transparent: !solid, depthWrite: solid, side: T.DoubleSide });

    const floorShape = new T.Shape(pts.map(p => new T.Vector2(p.x, -p.z)));
    // The floor sheet lets fallen zombies sink out of sight.
    const floor = new T.Mesh(new T.PlaneGeometry(60, 60), hide); floor.rotation.x = -Math.PI / 2; floor.position.y = -.012; floor.renderOrder = -20; this.add(floor);
    const dirt = new T.Mesh(new T.ShapeGeometry(floorShape), new T.MeshBasicMaterial({ color: solid ? 0x2a1512 : 0x140807, transparent: !solid, opacity: solid ? 1 : .3, depthWrite: false, side: T.DoubleSide }));
    dirt.rotation.x = -Math.PI / 2; dirt.position.y = -.004; this.add(dirt);

    this.walls = walls(pts);
    this.walls.forEach((w, i) => {
      const g = new T.Group();
      g.position.set(w.a.x, 0, w.a.z); g.rotation.y = Math.atan2(-w.dir.z, w.dir.x); this.add(g);
      const sheet = (x0, x1, y0, y1, z, mat, order, uv) => {
        const s = new T.Shape([new T.Vector2(x0, y0), new T.Vector2(x1, y0), new T.Vector2(x1, y1), new T.Vector2(x0, y1)]);
        breaches.forEach((b, k) => { if (b.wall === i) s.holes.push(new T.Path(edge(k).map(p => new T.Vector2(b.u + p.x, Math.max(y0 + .002, p.y))))); });
        const geo = new T.ShapeGeometry(s);
        if (uv) { const u = geo.attributes.uv, p = geo.attributes.position; for (let q = 0; q < p.count; q++) u.setXY(q, p.getX(q) / SKIN + i * .37, p.getY(q) / SKIN); }
        const m = new T.Mesh(geo, mat); m.position.z = z; m.renderOrder = order; g.add(m); return m;
      };
      const inward = w.n.x * -w.dir.z + w.n.z * w.dir.x > 0 ? 1 : -1; // which side of the sheet is the room
      sheet(-.02, w.len + .02, -.02, TALL, 0, hide, -20);
      sheet(0, w.len, 0, SKIN, .006 * inward, skin, 1, true);
    });
    this.gates = breaches.map((b, k) => this.gate(b, k));
  }

  gate(b, k) {
    const g = new T.Group(); // local axes: +z points into the room
    g.position.set(b.x, 0, b.z); g.rotation.y = Math.atan2(b.nx, b.nz); this.add(g);
    const r = rng(k + 90), inner = edge(k), outer = edge(k + 7, .13);
    // The hole outline was drawn along the wall direction, which can run either way.
    const { dir } = this.walls[b.wall], w = dir.x * b.nz - dir.z * b.nx > 0 ? 1 : -1;
    const strip = (A, za, B, zb, mat) => {
      const v = [], uv = [], ix = [];
      A.forEach((p, i) => { v.push(p.x * w, p.y, za, B[i].x * w, B[i].y, zb); uv.push(i * .12, 0, i * .12, .5); if (i) { const q = i * 2; ix.push(q - 2, q - 1, q, q - 1, q + 1, q); } });
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(v, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(ix); geo.computeVertexNormals();
      const m = new T.Mesh(geo, mat); g.add(m); return m;
    };
    const bricks = new T.MeshLambertMaterial({ map: brick(), side: T.DoubleSide });
    strip(inner, .008, inner.map(p => new T.Vector2(p.x * .97, p.y * .985)), -.2, bricks);
    strip(inner, .01, outer, .012, new T.MeshLambertMaterial({ map: brick(), color: 0xc9b4a6, side: T.DoubleSide }));
    strip(outer, .013, outer.map((p, i) => new T.Vector2(p.x * (1.03 + (i % 3) * .012), p.y * (1.012 + (i % 2) * .008))), .004, new T.MeshLambertMaterial({ color: 0xe6d6c4, side: T.DoubleSide }));

    const out = new T.Mesh(new T.CylinderGeometry(4.2, 4.2, 5, 24, 1, true, Math.PI / 2, Math.PI), new T.MeshBasicMaterial({ map: street(), side: T.BackSide }));
    out.position.set(0, 1.9, -.02); g.add(out);
    const ground = new T.Mesh(new T.CircleGeometry(4.2, 24, 0, Math.PI), new T.MeshBasicMaterial({ color: 0x2b110d })); ground.rotation.x = -Math.PI / 2; ground.position.set(0, .001, -.02); g.add(ground);
    const spill = new T.Mesh(new T.PlaneGeometry(2.2, 2.6), new T.MeshBasicMaterial({ map: glow('ember', 'rgba(255,110,40,.5)', 'rgba(255,60,20,0)'), transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    spill.rotation.x = -Math.PI / 2; spill.position.set(0, .006, .7); g.add(spill);

    for (let i = 0; i < 9; i++) { // rubble
      const s = .04 + r() * .08, m = new T.Mesh(new T.DodecahedronGeometry(s, 0), bricks); m.scale.y = .6;
      m.position.set((r() - .5) * 1.3, s * .4, .05 + r() * .4); m.rotation.set(r() * 6, r() * 6, r() * 6); g.add(m);
    }
    const planks = [];
    for (let i = 0; i < BOARDS; i++) {
      const p = new T.Group(), len = 1.22 + r() * .22;
      const m = new T.Mesh(new T.BoxGeometry(len, .17, .035), new T.MeshLambertMaterial({ map: wood(), color: new T.Color().setHSL(.07, .25, .62 + r() * .3) })); p.add(m);
      for (const e of [-1, 1]) for (const f of [-.04, .04]) { const n = new T.Mesh(new T.SphereGeometry(.011, 6, 4), new T.MeshLambertMaterial({ color: 0x55504c })); n.position.set(e * (len / 2 - .07), f, .02); p.add(n); }
      p.position.set((r() - .5) * .1, .26 + i * .34, .05 + (i % 2) * .02); p.rotation.z = (r() - .5) * .34;
      p.userData.home = p.position.clone(); p.userData.rot = p.rotation.z;
      g.add(p); planks.push(p);
    }
    return { g, planks, left: BOARDS, order: [2, 4, 0, 3, 1], shake: 0 };
  }
  /** Shows how many planks are left; torn ones tumble into the room, new ones slam on. */
  setBoards(k, n) {
    const q = this.gates[k];
    while (q.left > n) { q.left--; const p = q.planks[q.order[q.left]]; this.loose.push({ p, v: new T.Vector3((Math.random() - .5) * .9, 1.1, 1.3), s: (Math.random() - .5) * 9, t: 0 }); }
    while (q.left < n) { const p = q.planks[q.order[q.left]]; q.left++; this.loose = this.loose.filter(l => l.p !== p); p.visible = true; p.position.copy(p.userData.home); p.rotation.set(0, 0, p.userData.rot); p.userData.pop = 1; }
  }
  rattle(k) { this.gates[k].shake = 1; }
  update(dt) {
    this.loose = this.loose.filter(l => {
      l.t += dt; l.v.y -= 9.8 * dt; l.p.position.addScaledVector(l.v, dt); l.p.rotation.x += l.s * dt;
      if (l.p.position.y < .03) { l.p.position.y = .03; l.v.set(0, 0, 0); l.s = 0; l.p.rotation.x = Math.PI / 2; }
      if (l.t > 3) { l.p.visible = false; return false; }
      return true;
    });
    for (const q of this.gates) {
      q.shake = Math.max(0, q.shake - dt * 3);
      q.planks.forEach((p, i) => {
        if (this.loose.some(l => l.p === p)) return;
        p.userData.pop = Math.max(0, (p.userData.pop || 0) - dt * 5);
        p.position.z = p.userData.home.z + p.userData.pop * .25 + Math.sin(performance.now() / 22 + i) * .012 * q.shake;
      });
    }
  }
  dispose() { this.traverse(o => { o.geometry?.dispose(); }); this.removeFromParent(); }
}
