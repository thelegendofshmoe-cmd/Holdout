import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../js/room.js';
import { Horde, KINDS, trace, BOARDS } from '../js/horde.js';
import { Duel } from '../js/duel.js';
import { Trigger, bulletDamage, WEAPONS } from '../js/weapons.js';
import { readLook, whoIs, aimAt, metresAway } from '../js/looks.js';

const seeded = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const box = R.boxRoom(4, 4);
const L = [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 2 }, { x: 2, z: 2 }, { x: 2, z: 5 }, { x: 0, z: 5 }];
const game = (opt = {}) => {
  const h = new Horde({ pts: box, breaches: R.pickBreaches(box, 3, seeded()), rand: seeded(3), ...opt });
  h.addPlayer('a', 'Joe'); h.start(); return h;
};
const run = (h, s, each) => { for (let t = 0; t < s; t += 1 / 30) { h.update(1 / 30); each?.(h); } };

test('walls face inward whichever way round the room was marked', () => {
  for (const pts of [L, [...L].reverse(), box]) for (const w of R.walls(pts)) {
    const m = { x: (w.a.x + w.b.x) / 2 + w.n.x * .1, z: (w.a.z + w.b.z) / 2 + w.n.z * .1 };
    assert.ok(R.inside(pts, m));
  }
});
test('two phones marking the same corners get the same room', () => {
  const spin = (pts, a, x, z) => pts.map(p => ({ x: p.x * Math.cos(a) - p.z * Math.sin(a) + x, z: p.x * Math.sin(a) + p.z * Math.cos(a) + z }));
  const one = R.toFrame(spin(L, .7, 3, -2)).pts, two = R.toFrame(spin(L, -2.1, -8, 5)).pts;
  one.forEach((p, i) => assert.ok(R.dist(p, two[i]) < 1e-9));
  assert.ok(Math.abs(one[0].x) + Math.abs(one[0].z) + Math.abs(one[1].z) < 1e-9);
});
test('bad scans are explained', () => {
  assert.match(R.problem([box[0], box[1]]), /3 corners/);
  assert.match(R.problem([box[0], box[2], box[1], box[3]]), /cross/);
  assert.match(R.problem(R.boxRoom(1, 1)), /small/);
  assert.equal(R.problem(L), null);
});
test('openings sit on walls, spaced apart, and never open into the room', () => {
  for (let s = 1; s < 60; s++) for (const pts of [box, L, R.boxRoom(2, 2)]) {
    const b = R.pickBreaches(pts, 3, seeded(s * 991));
    assert.ok(b.length >= 2, 'found ' + b.length);
    for (const o of b) {
      assert.ok(!R.inside(pts, { x: o.x - o.nx * 1.2, z: o.z - o.nz * 1.2 }));
      assert.ok(R.inside(pts, { x: o.x + o.nx * .1, z: o.z + o.nz * .1 }));
      for (const q of b) assert.ok(q === o || Math.hypot(q.x - o.x, q.z - o.z) >= 1.4);
    }
  }
});
test('zombies tear boards down, climb in and end an idle game', () => {
  const h = game(); let sawTear = false, sawInside = false;
  run(h, 120, () => { for (const e of h.drain()) { if (e.type === 'board') sawTear = true; if (e.type === 'inside') sawInside = true; } });
  assert.ok(sawTear && sawInside);
  assert.equal(h.phase, 'over');
});
test('nobody is bitten in the first 15 seconds', () => {
  const h = game(); run(h, 15); assert.equal(h.players.a.hp, 100);
});
test('a player who shoots gets through waves and picks upgrades', () => {
  const h = game(); let t = 0;
  run(h, 400, () => {
    t++;
    if (h.phase === 'pick' && h.players.a.cards) { const c = h.players.a.cards; assert.equal(new Set(c).size, 3); assert.ok(h.choose('a', c[0])); }
    if (t % 6 === 0) { const z = h.zombies.find(q => q.st !== 'out'); if (z) h.shot('a', z.id, 30, false); }
  });
  assert.ok(h.wave >= 5, 'reached wave ' + h.wave);
  assert.ok(h.players.a.kills > 30 && h.players.a.weapons.length > 1);
});
test('boarding up works near an opening and not with a zombie on it', () => {
  const h = game(); const b = h.breaches[0], p = h.players.a;
  b.boards = 1; p.x = b.x + b.nx * .8; p.z = b.z + b.nz * .8; p.fixing = true;
  h.phase = 'prep'; h.timer = 99; run(h, 3.2);
  assert.equal(b.boards, BOARDS);
  b.boards = 2; h.spawn('walker', 0); h.zombies[0].st = 'tear';
  assert.equal(h.repairable(p), -1);
});
test('a friend can revive you', () => {
  const h = game(); h.addPlayer('b', 'Joey'); h.phase = 'prep'; h.timer = 99;
  h.players.a.up = false; h.players.a.hp = 0;
  run(h, 3.5); assert.ok(h.players.a.up);
});
test('bullets hit heads, bodies, and only pass a wall through its opening', () => {
  const b = { x: 0, z: -2, nx: 0, nz: 1 }, z = { id: 1, kind: 'walker', x: 0, z: -3, face: 0, st: 'out', b: 0 };
  const o = { x: 0, y: 1.5, z: 1 }, at = (x, y, zz) => { const d = { x: x - o.x, y: y - o.y, z: zz - o.z }, l = Math.hypot(d.x, d.y, d.z); return { x: d.x / l, y: d.y / l, z: d.z / l }; };
  assert.equal(trace(o, at(0, 1.6, -3), [z], [b]).head, true);
  assert.equal(trace(o, at(0, 1, -3), [z], [b]).head, false);
  assert.equal(trace(o, at(1, 1, -3), [z], [b]), null);
  assert.equal(trace(o, at(0, 1, 5), [z], [b]), null);
  const side = { ...z, x: 1.4 };
  assert.equal(trace({ ...o, x: 1.4 }, { x: 0, y: -.1, z: -.995 }, [side], [b]), null);
  assert.ok(trace({ ...o, x: 1.4 }, { x: 0, y: -.1, z: -.995 }, [{ ...side, st: 'in' }], [b]));
});
test('versus: hits, downs, shield, respawn and winning', () => {
  const d = new Duel({ winAt: 2 }); d.addPlayer('a', 'Joe'); d.addPlayer('b', 'Joey');
  assert.equal(d.shot('a', 'b', 50), null);
  d.start(); d.update(5.1); assert.equal(d.phase, 'play');
  assert.equal(d.shot('a', 'b', 60), 'hit'); assert.equal(d.shot('a', 'b', 60, true), 'down');
  assert.equal(d.shot('b', 'a', 60), null);
  assert.equal(d.shot('a', 'a', 60), null);
  d.update(6.1); assert.ok(d.players.b.up); assert.equal(d.shot('a', 'b', 60), 'blocked');
  d.update(3.1); d.shot('a', 'b', 200); assert.equal(d.phase, 'over'); assert.equal(d.players.a.kills, 2);
});
test('trigger: fire rate, single shot, empty, reload', () => {
  const t = new Trigger(['pistol', 'carbine']); let shots = 0;
  for (let s = 0; s < 1; s += .01) if (t.update(s, true) === 'shot') shots++;
  assert.equal(shots, 1);
  t.swap('carbine'); shots = 0; let s = 2;
  for (; s < 3; s += .005) if (t.update(s, true) === 'shot') shots++;
  assert.ok(shots >= 8 && shots <= 10, shots);
  s += .2; t.mags.carbine = 0; assert.equal(t.update(s, true), 'empty');
  assert.ok(t.reload(s)); assert.equal(t.update(s + 1, true), null); assert.equal(t.update(s + 2, true), 'reloaded'); assert.equal(t.ammo, 30);
});
test('damage drops with distance and rises for heads', () => {
  for (const id in WEAPONS) { assert.ok(bulletDamage(id, 1) > bulletDamage(id, 99)); assert.ok(bulletDamage(id, 1, true) > bulletDamage(id, 1)); }
});
test('players are told apart by shirt colour, even in dimmer light', () => {
  const shirt = (r, g, b, k = 1) => { const a = [], q = seeded(5); for (let i = 0; i < 400; i++) { const n = (.85 + q() * .3) * k; a.push(r * n, g * n, b * n, 255); } return readLook(a); };
  const crew = [{ id: 'red', look: shirt(190, 40, 40) }, { id: 'blue', look: shirt(40, 70, 190) }, { id: 'black', look: shirt(30, 30, 32) }, { id: 'none', look: null }];
  assert.equal(whoIs(shirt(190, 40, 40, .7), crew).id, 'red');
  assert.equal(whoIs(shirt(40, 70, 190, .7), crew).id, 'blue');
  assert.equal(whoIs(shirt(60, 200, 60), crew), null);
});
test('crosshair: body, head, close miss, clear miss', () => {
  const p = { x: .4, y: .2, w: .2, h: .6 };
  assert.equal(aimAt([p]).head, false);
  assert.equal(aimAt([p], .5, .24).head, true);
  assert.ok(aimAt([p], .7, .5).near);
  assert.equal(aimAt([p], .95, .5), null);
  assert.ok(metresAway(.5, 1) < metresAway(.1, 1));
});
