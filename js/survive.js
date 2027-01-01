// Zombies mode on the phone: scan the room, line up with friends, then fight.
import * as T from '../vendor/three.min.js';
import { Horde, trace, UPGRADES, KINDS } from './horde.js';
import { toFrame, problem, pickBreaches, boxRoom, dist, area } from './room.js';
import { bulletDamage, WEAPONS } from './weapons.js';
import { RoomView } from './roomview.js';
import { ZombieView, Bits } from './zombieview.js';
import { scatter } from './shooter.js';
import * as ui from './ui.js';
import { play, buzz } from './sound.js';
const { $ } = ui;
const unpack = a => ({ id: a[0], kind: a[1], x: a[2], z: a[3], face: a[4], st: a[5], b: a[6], t: a[7] });
const HOT = 0xffb35a;

export class Survive {
  constructor(app) { this.app = app; this.root = new T.Group(); app.stage.scene.add(this.root); this.phase = 'idle'; }

  /* ---------- scanning ---------- */
  /** `guide` is the host's room when joining: then only its first two corners need marking. */
  beginScan(guide) {
    this.phase = 'scan'; this.guide = guide; this.raw = []; this.root.visible = false;
    this.marks = new T.Group(); this.app.stage.scene.add(this.marks);
    const flat = new T.MeshBasicMaterial({ color: HOT, transparent: true, opacity: .95, side: T.DoubleSide, depthTest: false });
    this.ring = new T.Group(); for (const [a, b] of [[.095, .115], [0, .018]]) { const m = new T.Mesh(new T.RingGeometry(a, b, 36), flat); m.rotation.x = -Math.PI / 2; this.ring.add(m); } this.marks.add(this.ring);
    this.lineMat = flat; this.posts = new T.Group(); this.marks.add(this.posts); this.rubber = this.bar(); this.marks.add(this.rubber);
    ui.show('scan'); $('undo').hidden = false; $('scanDone').hidden = !!guide;
    $('skip').textContent = guide ? 'Skip: I am in the middle, facing wall 1' : 'Skip: use a square around me';
    this.scanTips();
  }
  cancelScan() { this.marks?.removeFromParent(); this.marks = null; this.phase = 'idle'; }
  /** The camera view closed in the middle of a game: remember where we were. */
  stepOut() { if (this.phase !== 'scan') this.held = this.phase; this.cancelScan(); }
  bar() { return new T.Mesh(new T.BoxGeometry(1, .012, .025), this.lineMat); }
  stretch(m, a, b, y) { const l = Math.max(.001, dist(a, b)); m.scale.x = l; m.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2); m.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x); }
  /** Where the crosshair meets the floor. */
  floorPoint() {
    const y = this.app.sense.floorY; if (y === null) return null;
    const { o, d } = this.app.stage.ray(); if (d.y > -.04) return null;
    const t = (y - o.y) / d.y; return t > 0 && t < 14 ? { x: o.x + d.x * t, z: o.z + d.z * t } : null;
  }
  scanTips() {
    const n = this.raw.length, still = !this.app.sense.walks;
    let a, b;
    if (this.app.sense.floorY === null) { a = 'Finding the floor'; b = 'Point at the floor and move the phone slowly from side to side.'; }
    else if (this.guide) { a = n ? 'Now corner 2' : 'Find corner 1'; b = n ? 'Mark the second corner the host marked.' : 'Mark the same first corner the host marked, so you both see the same zombies.'; }
    else if (!n) { a = 'Mark the first corner'; b = (still ? 'Stand still in the middle. ' : '') + 'Aim the dot where a wall corner meets the floor, then tap anywhere on the screen.'; }
    else if (n < 3) { a = `${n} marked. Next corner`; b = 'Go around the room in order. Furniture in the way? Aim where the corner would be.'; }
    else { a = `${n} marked`; b = `${Math.round(area(this.raw) * 10) / 10} m² so far. Mark any corners left, then tap Done.`; }
    const wall = n && this.aimed ? `  This wall: ${dist(this.raw[n - 1], this.aimed).toFixed(1)} m.` : '';
    $('scanTitle').textContent = a; $('scanText').textContent = b + wall;
    $('undo').disabled = !n; $('scanDone').disabled = n < 3; $('mark').disabled = !this.aimed;
  }
  mark() {
    if (this.phase !== 'scan' || !this.aimed) return;
    if (this.raw.some(p => dist(p, this.aimed) < .25)) { if (this.raw.length > 2 && dist(this.raw[0], this.aimed) < .25) return this.finishScan(); return ui.toast('That is almost on top of another corner.'); }
    this.raw.push(this.aimed); play('mark'); buzz(25); this.drawPosts();
    if (this.guide && this.raw.length === 2) {
      const want = dist(this.guide.pts[0], this.guide.pts[1]), got = dist(this.raw[0], this.raw[1]);
      if (Math.abs(want - got) > Math.max(.5, want * .25)) { this.raw = []; this.drawPosts(); return ui.toast(`Those corners are ${got.toFixed(1)} m apart, but the host's are ${want.toFixed(1)} m. Try again.`, 5000); }
      this.settle(toFrame(this.raw), this.guide.pts, this.guide.breaches);
    }
  }
  undo() { this.raw.pop(); this.drawPosts(); }
  drawPosts() {
    this.posts.clear(); const y = this.app.sense.floorY || 0;
    this.raw.forEach((p, i) => { const m = new T.Mesh(new T.BoxGeometry(.018, 2.3, .018), this.lineMat); m.position.set(p.x, y + 1.15, p.z); this.posts.add(m); if (i) { const l = this.bar(); this.stretch(l, this.raw[i - 1], p, y + .01); this.posts.add(l); } });
    if (this.raw.length > 2) { const l = this.bar(); l.material = new T.MeshBasicMaterial({ color: HOT, transparent: true, opacity: .35, depthTest: false }); this.stretch(l, this.raw.at(-1), this.raw[0], y + .01); this.posts.add(l); }
  }
  finishScan() {
    const bad = problem(this.raw); if (bad) return ui.toast(bad);
    const f = toFrame(this.raw); this.open(f);
  }
  skip() {
    const c = this.app.stage.camera, p = new T.Vector3().setFromMatrixPosition(c.matrixWorld), d = new T.Vector3(); c.getWorldDirection(d);
    if (this.app.sense.floorY === null) this.app.sense.floorY = p.y - 1.4;
    const l = Math.hypot(d.x, d.z) || 1, fx = d.x / l, fz = d.z / l, at = (x, z) => ({ x: p.x - fz * x - fx * z, z: p.z + fx * x - fz * z }); // x right, -z ahead
    if (!this.guide) return this.open(toFrame(boxRoom().map(q => at(q.x, q.z))));
    // Joining: put the middle of the host's room here, with wall 1 straight ahead.
    const g = this.guide.pts, m = g.reduce((s, q) => ({ x: s.x + q.x / g.length, z: s.z + q.z / g.length }), { x: 0, z: 0 }), k = m.z > 0 ? 1 : -1;
    const put = q => at((q.x - m.x) * k, (q.z - m.z) * k);
    this.settle(toFrame([put(g[0]), put(g[1])]), g, this.guide.breaches);
  }
  open(f) {
    const breaches = pickBreaches(f.pts, Math.min(4, 2 + Math.floor(f.pts.length / 3) + (area(f.pts) > 16 ? 1 : 0)));
    if (!breaches.length) return ui.toast('The walls are too short for zombies to break through. Mark a bigger space.');
    this.settle(f, f.pts, breaches);
  }
  /** The room is known: build its haunted version on top of the real one. */
  settle(f, pts, breaches) {
    this.marks.removeFromParent(); this.marks = null;
    this.root.position.set(f.origin.x, this.app.sense.floorY || 0, f.origin.z); this.root.rotation.y = f.yaw; this.root.visible = true; this.root.updateMatrixWorld(true);
    if (this.room) { this.phase = this.held; this.seenCards = null; return this.app.roomBack(this.phase === 'play'); } // same game, lined up again
    this.pts = pts; this.breaches = breaches;
    this.room = new RoomView(pts, breaches); this.zombies = new ZombieView(); this.bits = new Bits(); this.root.add(this.room, this.zombies, this.bits);
    this.snap = null; this.phase = 'set'; play('wave');
    this.app.roomReady({ pts, breaches });
  }

  /* ---------- playing ---------- */
  startPlay() {
    this.phase = 'play'; this.sendIn = 0; this.outbox = []; this.groan = 1; this.seenCards = null; this.owned = ['pistol'];
    this.app.shooter.equip(['pistol']); this.app.shooter.start(); ui.show('hud'); $('boxes').replaceChildren(); $('feed').replaceChildren();
  }
  hostStart(players) {
    this.horde = new Horde({ pts: this.pts, breaches: this.breaches });
    players.forEach(p => this.horde.addPlayer(p.id, p.name)); this.horde.start();
  }
  hostMessage(from, m) {
    const h = this.horde, p = h?.players[from]; if (!p) return;
    const n = v => Number.isFinite(v);
    if (m.t === 'pose' && n(m.x) && n(m.z)) { p.x = m.x; p.z = m.z; p.fixing = !!m.fix; p.look = m.l && n(m.l[0]) && n(m.l[1]) ? { x: m.l[0], z: m.l[1] } : null; }
    if (m.t === 'shot' && n(m.dmg)) h.shot(from, m.z, m.dmg, m.head);
    if (m.t === 'card') h.choose(from, m.c);
  }
  /** From the host's phone, about 12 times a second. */
  receive(s, events) { this.snap = s; events.forEach(e => this.event(e)); }
  get me() { return this.snap?.p.find(p => p.id === this.app.net.id); }
  bearing(x, z) { const { o, d } = this.here, a = Math.atan2(d.x, -d.z), b = Math.atan2(x - o.x, -(z - o.z)); return { a: Math.atan2(Math.sin(b - a), Math.cos(b - a)), d: Math.hypot(x - o.x, z - o.z) }; }

  event(e) {
    const at = (x, z) => this.bearing(x, z), gate = this.breaches[e.b], mine = this.app.net.id;
    if (e.type === 'prep') { ui.bigOff(); }
    if (e.type === 'wave') { play('wave'); buzz([80, 60, 160]); ui.big('Wave ' + e.wave, e.wave === 3 ? 'Runners are coming' : e.wave === 5 ? 'Something big is coming' : ''); }
    if (e.type === 'board') { play('board', at(gate.x, gate.z)); this.bits.burst({ x: gate.x, y: 1.1, z: gate.z }, 0xb98a55, 10); }
    if (e.type === 'nail') { play('nail', at(gate.x, gate.z)); buzz(20); }
    if (e.type === 'inside' && Math.random() < .7) { const z = this.snap.z.map(unpack).find(q => q.id === e.id); if (z) play('groan', at(z.x, z.z)); }
    if (e.type === 'swing') { const z = this.snap.z.map(unpack).find(q => q.id === e.id); if (z) play('groan', at(z.x, z.z)); }
    if (e.type === 'bite' && e.to === mine) { play('bite', at(e.x, e.z)); buzz([60, 30, 90]); ui.hurt(.35 + e.dmg / 40); }
    if (e.type === 'kill') {
      this.zombies.kill(e.id, e.head); const s = KINDS[e.kind].size;
      this.bits.burst({ x: e.x, y: (e.head ? 1.6 : 1.1) * s, z: e.z }, 0x7d9a4a, e.head ? 26 : 14, e.head ? 1.9 : 1.2);
      if (e.by === mine) { ui.hitmark('kill'); play('kill'); }
    }
    if (e.type === 'down') { ui.feed(`${e.name} is down`); if (e.id === mine) { play('down'); buzz([200, 80, 300]); } }
    if (e.type === 'revived') { ui.feed(`${e.name} is back up`); if (e.id === mine) play('back'); }
    if (e.type === 'clear') { play('clear'); }
    if (e.type === 'over') this.app.gameOver(e.wave, this.snap.p);
  }

  update(dt) {
    const { stage, sense, shooter, controls: c, net } = this.app;
    if (this.phase === 'scan') {
      const y = sense.floorY; this.aimed = this.floorPoint(); this.ring.visible = !!this.aimed; this.rubber.visible = !!this.aimed && this.raw.length > 0;
      if (this.aimed) { this.ring.position.set(this.aimed.x, y + .006, this.aimed.z); if (this.raw.length) this.stretch(this.rubber, this.raw.at(-1), this.aimed, y + .008); }
      this.tipIn = (this.tipIn || 0) - dt; if (this.tipIn <= 0) { this.tipIn = .12; this.scanTips(); }
      return;
    }
    if (this.phase === 'idle') return;
    this.here = stage.ray(this.root); const { o, d } = this.here;
    if (this.phase === 'play') {
      if (net.isHost) {
        this.hostMessage(net.id, { t: 'pose', x: o.x, z: o.z, fix: c.fix, l: sense.walks ? null : [d.x, d.z] });
        if (!this.frozen) this.horde.update(dt);
        const ev = this.horde.drain(), s = this.horde.snapshot(); this.outbox.push(...ev);
        this.sendIn -= dt; if (this.sendIn <= 0 || ev.some(e => e.type === 'over')) { this.sendIn = .08; // the ending must go out at once: nothing is sent after it
          if (net.links.size) net.cast({ t: 's', s, e: this.outbox }); this.outbox = []; }
        this.receive(s, ev);
      } else { this.sendIn -= dt; if (this.sendIn <= 0) { this.sendIn = .1; net.send({ t: 'pose', x: +o.x.toFixed(2), z: +o.z.toFixed(2), fix: c.fix, l: sense.walks ? null : [d.x, d.z] }); } }
      if (this.snap && this.phase === 'play') this.fight(dt);
    }
    this.room.update(dt); this.zombies.update(dt, stage.now); this.bits.update(dt);
  }

  fight(dt) {
    const { shooter, controls: c, net, stage, sense } = this.app, s = this.snap, me = this.me, { o, d } = this.here; if (!me) return;
    const list = s.z.map(unpack); this.zombies.sync(list); s.b.forEach((n, i) => this.room.setBoards(i, n));
    list.forEach(z => { if (z.st === 'tear') this.room.rattle(z.b); });
    // New gear from upgrade cards.
    me.weapons.forEach(w => { if (!this.owned.includes(w)) { this.owned.push(w); shooter.give(w); } }); shooter.t.reloadSpeed = me.reload;
    const seen = new Map(list.map(z => [z.id, this.zombies.map.get(z.id)])); // aim at what is on screen, not at the last network update
    const targets = list.map(z => { const v = seen.get(z.id); return v ? { ...z, x: v.position.x, z: v.position.z, face: v.rotation.y } : z; });
    shooter.update(dt, me.up && !me.cards && !this.frozen, !stage.renderer.xr.isPresenting, (id, spread) => {
      const total = new Map(), right = new T.Vector3(-d.z, 0, d.x).normalize(), up = new T.Vector3().crossVectors(right, d);
      for (let i = 0; i < WEAPONS[id].pellets; i++) {
        const [a, b] = scatter(spread), q = d.clone().addScaledVector(right, a).addScaledVector(up, b).normalize(), h = trace(o, q, targets, this.breaches);
        if (!h) { this.puff(o, q); continue; }
        this.bits.burst(h, 0x7d9a4a, 4, .8, .5); const k = total.get(h.id) || { dmg: 0, head: false }; k.dmg += bulletDamage(id, h.t, h.head, me.dmg); k.head ||= h.head; total.set(h.id, k);
      }
      for (const [z, k] of total) { net.send({ t: 'shot', z, dmg: k.dmg, head: k.head }); this.zombies.flinch(z); ui.hitmark(k.head ? 'head' : ''); play(k.head ? 'head' : 'tick'); }
    });
    if (!stage.renderer.xr.isPresenting) this.app.cam.setZoom(shooter.zoom);
    shooter.hud(me.hp, me.max); ui.fadeHurt(dt, me.up ? Math.max(0, .75 - me.hp / me.max) : .9);
    // Board-up button appears only when it would do something.
    const can = Horde.prototype.repairable.call({ breaches: this.breaches.map((b, i) => ({ ...b, boards: s.b[i] })), zombies: list }, { x: o.x, z: o.z }, sense.walks ? null : d);
    const showFix = me.up && can >= 0 && s.phase !== 'over'; if ($('fix').hidden === showFix) { $('fix').hidden = !showFix; if (!showFix) c.fix = false; }
    // Text at the top.
    if (s.phase === 'prep') ui.headline('Wave ' + s.wave, `Starts in ${Math.ceil(s.timer)}`); else if (s.phase === 'wave') ui.headline('Wave ' + s.wave, `${s.left} left`); else ui.headline('Wave ' + s.wave, 'Cleared');
    ui.scores(s.p.map(p => ({ text: (s.p.length > 1 ? p.name + '  ' : '') + p.points + ' pts' + (p.up ? '' : '  down'), me: p.id === net.id })));
    if (!me.up && s.phase !== 'over') { const n = Math.round(me.revive * 100); ui.big('You are down', n ? `Getting you up: ${n}%` : 'A friend can stand next to you for 3 seconds', 400); }
    this.cards(me, s); this.threats(list); this.voices(dt, list);
  }
  puff(o, q) { // bullet hits a real wall
    for (const w of this.room.walls) { const k = q.x * w.n.x + q.z * w.n.z; if (k >= 0) continue; const t = ((w.a.x - o.x) * w.n.x + (w.a.z - o.z) * w.n.z) / k; if (t < .2) continue; const p = { x: o.x + q.x * t, y: o.y + q.y * t, z: o.z + q.z * t }, u = (p.x - w.a.x) * w.dir.x + (p.z - w.a.z) * w.dir.z; if (u > 0 && u < w.len && p.y > 0 && p.y < 2.6) { p.x += w.n.x * .03; p.z += w.n.z * .03; this.bits.burst(p, 0xd9c7b2, 5, .7, .4); return; } }
  }
  cards(me, s) {
    const k = me.cards ? me.cards.join() : ''; if (k === this.seenCards) return; this.seenCards = k;
    if (!k) { ui.sheet('cards', false); if (s.phase === 'pick') ui.big('Ready', 'Waiting for the others', 1500); return; }
    $('cardsTitle').textContent = `Wave ${s.wave} cleared`; this.app.controls.reset();
    $('deal').replaceChildren(...me.cards.map(id => { const b = ui.el('button'); b.append(ui.el('b', UPGRADES[id].name), ui.el('span', UPGRADES[id].text)); b.onclick = () => { play('loaded'); buzz(20); this.app.net.send({ t: 'card', c: id }); }; return b; }));
    ui.sheet('cards');
  }
  threats(list) { // arrows for zombies you cannot see
    const box = $('threats'), half = Math.atan(1 / this.app.stage.camera.projectionMatrix.elements[0]) + .05;
    const near = list.filter(z => z.st !== 'out').map(z => ({ z, ...this.bearing(z.x, z.z) })).filter(q => Math.abs(q.a) > half).sort((a, b) => a.d - b.d).slice(0, 4);
    while (box.children.length < 4) box.append(ui.el('i'));
    [...box.children].forEach((e, i) => { const q = near[i]; e.hidden = !q; if (q) { e.style.transform = `rotate(${q.a}rad)`; e.className = q.d < 1.6 ? 'near' : ''; } });
  }
  voices(dt, list) { this.groan -= dt; if (this.groan > 0 || !list.length) return; this.groan = .9 + Math.random() * 2.4 / Math.sqrt(list.length); const z = list[Math.floor(Math.random() * list.length)]; play('groan', this.bearing(z.x, z.z)); }

  clear() { // tidy up between games
    this.marks?.removeFromParent(); this.marks = null; this.room?.dispose(); [this.zombies, this.bits].forEach(o => o?.removeFromParent()); this.room = null; this.horde = null; this.snap = null; this.phase = 'idle'; this.frozen = false; $('threats').replaceChildren();
  }
}
