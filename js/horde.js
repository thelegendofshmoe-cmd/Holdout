// The zombie game itself: waves, breaking in, chasing, biting, picking upgrades.
// No drawing and no phone features in here, so it can be tested on its own.
// In a group game only the host runs this and sends everyone the result.
import { HOLE, inside, centre } from './room.js';

export const KINDS = {
  walker: { hp: 62,  speed: .5,  dmg: 14, size: 1,    pay: 10 },
  runner: { hp: 42,  speed: 1.15, dmg: 9, size: .94, pay: 15 },
  brute:  { hp: 280, speed: .42, dmg: 28, size: 1.2,  pay: 40 },
};
export const BOARDS = 5;
export const REACH = .95;      // how close a zombie gets before it swings
const TEAR = 1.7;              // seconds to rip off one board
const WINDUP = .55, SWING_EVERY = 1.5;
const REPAIR = .7;             // seconds to nail one board back
const REVIVE = 3;

export const UPGRADES = {
  carbine:  { name: 'Carbine', text: 'Full auto. Hold to fire.', weapon: 'carbine' },
  shotgun:  { name: 'Shotgun', text: 'Eight pellets. Best up close.', weapon: 'shotgun' },
  marksman: { name: 'Marksman', text: 'Huge hits, slow to fire.', weapon: 'marksman' },
  hollow:   { name: 'Hollow points', text: '25% more damage.' },
  hands:    { name: 'Fast hands', text: 'Reload 35% faster.' },
  vest:     { name: 'Padded vest', text: '30 more health.' },
  medkit:   { name: 'Medkit', text: 'Full health, right now.' },
  planks:   { name: 'Truckload of planks', text: 'Every opening boarded up again.' },
};

const pick = (list, rand) => list[Math.floor(rand() * list.length)];

export class Horde {
  constructor({ pts, breaches, rand = Math.random }) {
    this.pts = pts;
    this.mid = centre(pts);
    this.rand = rand;
    this.breaches = breaches.map(b => ({ ...b, boards: BOARDS, tear: 0, fix: 0 }));
    this.players = {};
    this.zombies = [];
    this.wave = 0;
    this.phase = 'ready';   // ready, prep, wave, pick, over
    this.timer = 0;
    this.queue = 0;
    this.spawnIn = 0;
    this.nextId = 1;
    this.events = [];
  }
  addPlayer(id, name) {
    this.players[id] = { id, name, x: this.mid.x, z: this.mid.z, hp: 100, max: 100, up: true, hurt: 0, kills: 0, points: 0, dmg: 1, reload: 1, weapons: ['pistol'], cards: null, revive: 0, fixing: false };
  }
  removePlayer(id) { delete this.players[id]; }
  get crew() { return Object.values(this.players); }
  emit(type, data = {}) { this.events.push({ type, ...data }); }
  /** Things that happened since the last call, for sounds and effects. */
  drain() { const e = this.events; this.events = []; return e; }

  start() { this.beginPrep(5); }
  beginPrep(seconds) {
    this.wave++;
    this.phase = 'prep';
    this.timer = seconds;
    this.emit('prep', { wave: this.wave });
  }
  beginWave() {
    const crowd = Math.max(1, this.crew.length);
    this.phase = 'wave';
    this.queue = Math.round((4 + this.wave * 2) * (1 + (crowd - 1) * .6));
    this.maxOut = Math.min(12, 3 + this.wave + (crowd - 1) * 2);
    this.spawnIn = .2;
    this.emit('wave', { wave: this.wave });
  }
  rollKind() {
    const r = this.rand();
    if (this.wave >= 5 && r < .1 + this.wave * .01) return 'brute';
    if (this.wave >= 3 && r > .75 - this.wave * .03) return 'runner';
    return 'walker';
  }
  spawn(kind = this.rollKind(), at = Math.floor(this.rand() * this.breaches.length)) {
    const b = this.breaches[at], k = KINDS[kind];
    const side = (this.rand() - .5) * .9, back = 2.6 + this.rand() * .6;
    this.zombies.push({
      id: this.nextId++, kind, b: at,
      x: b.x - b.nx * back - b.nz * side, z: b.z - b.nz * back + b.nx * side,
      hp: k.hp * (1 + .13 * (this.wave - 1)), speed: k.speed * (.88 + this.rand() * .24) * (1 + Math.min(.4, this.wave * .025)),
      st: 'out', t: 0, face: Math.atan2(b.nx, b.nz), stun: 0,
    });
  }
  target(z) {
    let best = null, d = 1e9;
    for (const p of this.crew) if (p.up) {
      const q = Math.hypot(p.x - z.x, p.z - z.z);
      if (q < d) { d = q; best = p; }
    }
    return best && { p: best, d };
  }
  walk(z, tx, tz, dt, stop = 0) {
    const dx = tx - z.x, dz = tz - z.z, d = Math.hypot(dx, dz);
    if (d < 1e-4) return 0;
    const want = Math.atan2(dx, dz);
    let turn = want - z.face;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    z.face += Math.max(-4 * dt, Math.min(4 * dt, turn));
    const step = Math.min(Math.max(0, d - stop), z.speed * dt * (z.stun > 0 ? .25 : 1));
    z.x += dx / d * step; z.z += dz / d * step;
    return d - step;
  }

  update(dt) {
    if (this.phase === 'over' || this.phase === 'ready') return;
    this.timer -= dt;
    if (this.phase === 'prep' && this.timer <= 0) this.beginWave();
    if (this.phase === 'pick' && (this.timer <= 0 || this.crew.every(p => !p.cards))) {
      for (const p of this.crew) if (p.cards) this.choose(p.id, p.cards[0]);
      this.beginPrep(8);
    }
    if (this.phase === 'wave') {
      this.spawnIn -= dt;
      if (this.queue > 0 && this.spawnIn <= 0 && this.zombies.length < this.maxOut) {
        this.spawn();
        this.queue--;
        this.spawnIn = Math.max(.6, 2.4 - this.wave * .15) * (.7 + this.rand() * .6);
      }
      if (this.queue === 0 && this.zombies.length === 0) this.endWave();
    }
    for (const z of this.zombies) this.think(z, dt);
    this.spreadOut(dt);
    this.repairs(dt);
    this.mend(dt);
    if (this.crew.length && this.crew.every(p => !p.up) && this.phase !== 'over') {
      this.phase = 'over';
      this.emit('over', { wave: this.wave });
    }
  }

  think(z, dt) {
    const b = this.breaches[z.b], k = KINDS[z.kind];
    z.stun = Math.max(0, z.stun - dt);
    z.t += dt;
    if (z.st === 'out') {
      const others = this.zombies.some(o => o !== z && o.b === z.b && (o.st === 'tear' || o.st === 'climb'));
      const wait = others ? 1.15 : .42;
      if (this.walk(z, b.x - b.nx * wait, b.z - b.nz * wait, dt) < .06 && !others) { z.st = b.boards > 0 ? 'tear' : 'climb'; z.t = 0; }
    } else if (z.st === 'tear') {
      this.walk(z, b.x, b.z, dt, .4);
      if (b.boards <= 0) { z.st = 'climb'; z.t = 0; return; }
      b.tear += dt * (z.kind === 'brute' ? 2.5 : 1);
      if (b.tear >= TEAR) {
        b.tear = 0; b.boards--;
        this.emit('board', { b: z.b, left: b.boards });
      }
    } else if (z.st === 'climb') {
      if (this.walk(z, b.x + b.nx * .45, b.z + b.nz * .45, dt) < .06) { z.st = 'in'; z.t = 0; this.emit('inside', { id: z.id }); }
    } else {
      const g = this.target(z);
      if (!g) return;
      if (z.st === 'in') {
        this.walk(z, g.p.x, g.p.z, dt, REACH * .9);
        if (g.d < REACH + .1 && z.t > .3) { z.st = 'hit'; z.t = 0; this.emit('swing', { id: z.id }); }
      } else if (z.st === 'hit') {
        if (!z.landed && z.t >= WINDUP) {
          z.landed = true;
          if (g.d < REACH + .35) this.hurt(g.p, k.dmg, z);
        }
        if (z.t >= SWING_EVERY) { z.landed = false; z.st = 'in'; z.t = .3; }
      }
    }
  }

  spreadOut(dt) {
    const list = this.zombies.filter(z => z.st === 'in' || z.st === 'hit');
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      let dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz);
      if (d >= .6) continue;
      if (d < 1e-3) { dx = .01; dz = .01 * (a.id - b.id); d = Math.hypot(dx, dz); }
      const push = (.6 - d) * Math.min(1, dt * 5) / d / 2;
      a.x += dx * push; a.z += dz * push; b.x -= dx * push; b.z -= dz * push;
    }
    // Never let a crowd shove one right into a player's face.
    for (const z of list) for (const p of this.crew) {
      const dx = z.x - p.x, dz = z.z - p.z, d = Math.hypot(dx, dz) || .01;
      if (d < .8) { z.x = p.x + dx / d * .8; z.z = p.z + dz / d * .8; }
    }
  }
  hurt(p, dmg, z) {
    if (!p.up) return;
    p.hp -= dmg; p.hurt = 4.5;
    this.emit('bite', { to: p.id, x: z.x, z: z.z, dmg });
    if (p.hp <= 0) { p.hp = 0; p.up = false; p.revive = 0; this.emit('down', { id: p.id, name: p.name }); }
  }
  mend(dt) {
    for (const p of this.crew) {
      if (p.up) {
        p.hurt -= dt;
        if (p.hurt <= 0) p.hp = Math.min(p.max, p.hp + 14 * dt);
      } else {
        const helper = this.crew.some(q => q.up && Math.hypot(q.x - p.x, q.z - p.z) < 1.3);
        p.revive = helper ? p.revive + dt : Math.max(0, p.revive - dt);
        if (p.revive >= REVIVE) { p.up = true; p.hp = p.max * .5; p.hurt = 0; this.emit('revived', { id: p.id, name: p.name }); }
      }
    }
  }
  /** The opening a player could board up right now: near it, or facing it from a fixed spot. */
  repairable(p, look) {
    let best = -1, d = 1.5;
    this.breaches.forEach((b, i) => {
      if (b.boards >= BOARDS || this.zombies.some(z => z.b === i && (z.st === 'tear' || z.st === 'climb'))) return;
      const q = Math.hypot(b.x - p.x, b.z - p.z);
      if (q < d) { d = q; best = i; }
      else if (look && best < 0 && ((b.x - p.x) * look.x + (b.z - p.z) * look.z) / (q || 1) > .93) best = i;
    });
    return best;
  }
  repairs(dt) {
    for (const p of this.crew) {
      if (!p.fixing || !p.up) continue;
      const i = this.repairable(p, p.look);
      if (i < 0) continue;
      const b = this.breaches[i];
      b.fix += dt;
      if (b.fix >= REPAIR) { b.fix = 0; b.boards++; p.points += 5; this.emit('nail', { b: i, left: b.boards }); }
    }
  }
  /** A bullet landed. Damage is worked out by the shooter's phone. */
  shot(pid, zid, dmg, head) {
    const p = this.players[pid], z = this.zombies.find(q => q.id === zid);
    if (!p || !p.up || !z || !(dmg > 0)) return null;
    z.hp -= Math.min(dmg, 2000);
    z.stun = Math.max(z.stun, z.kind === 'brute' ? .12 : .3);
    if (z.st === 'hit' && !z.landed && z.kind !== 'brute') { z.st = 'in'; z.t = 0; }
    if (z.hp > 0) return 'hit';
    this.zombies = this.zombies.filter(q => q !== z);
    p.kills++;
    p.points += KINDS[z.kind].pay + (head ? 10 : 0);
    this.emit('kill', { id: z.id, by: pid, head: !!head, x: z.x, z: z.z, face: z.face, kind: z.kind });
    return 'kill';
  }
  endWave() {
    this.phase = 'pick';
    this.timer = 25;
    for (const p of this.crew) {
      if (!p.up) { p.up = true; p.hp = p.max * .6; }
      p.cards = this.deal(p);
    }
    this.emit('clear', { wave: this.wave });
  }
  deal(p) {
    const guns = Object.keys(UPGRADES).filter(k => UPGRADES[k].weapon && !p.weapons.includes(k));
    const rest = ['hollow', 'hands', 'vest', 'planks'].filter(k => k !== 'planks' || this.breaches.some(b => b.boards < BOARDS));
    if (p.hp < p.max * .7) rest.push('medkit');
    const out = [];
    if (guns.length) out.push(pick(guns, this.rand));
    while (out.length < 3) { const c = pick(rest, this.rand); if (!out.includes(c)) out.push(c); }
    return out;
  }
  choose(pid, card) {
    const p = this.players[pid];
    if (!p || !p.cards || !p.cards.includes(card)) return false;
    p.cards = null;
    if (UPGRADES[card].weapon) p.weapons.push(card);
    if (card === 'hollow') p.dmg *= 1.25;
    if (card === 'hands') p.reload *= 1.35;
    if (card === 'vest') { p.max += 30; p.hp += 30; }
    if (card === 'medkit') p.hp = p.max;
    if (card === 'planks') this.breaches.forEach(b => { b.boards = BOARDS; b.tear = 0; });
    return true;
  }
  /** Small enough to send to every phone many times a second. */
  snapshot() {
    const r = v => Math.round(v * 100) / 100;
    return {
      wave: this.wave, phase: this.phase, timer: r(Math.max(0, this.timer)), left: this.queue + this.zombies.length,
      z: this.zombies.map(z => [z.id, z.kind, r(z.x), r(z.z), r(z.face), z.st, z.b, r(z.t)]),
      b: this.breaches.map(b => b.boards),
      p: this.crew.map(p => ({ id: p.id, name: p.name, x: r(p.x), z: r(p.z), hp: Math.ceil(p.hp), max: p.max, up: p.up, kills: p.kills, points: p.points, dmg: p.dmg, reload: p.reload, weapons: p.weapons, cards: p.cards, revive: r(p.revive / REVIVE) })),
    };
  }
}

/**
 * Follows one bullet. `o` is where it starts, `d` its direction (length 1), both in the room frame.
 * Zombies still outside can only be hit through an opening, the same as in real life.
 */
export function trace(o, d, zombies, breaches) {
  let best = null;
  for (const z of zombies) {
    const s = KINDS[z.kind].size;
    const reach = z.st === 'hit' ? .16 : .08;
    const fx = Math.sin(z.face), fz = Math.cos(z.face);
    const head = sphere(o, d, z.x + fx * reach, 1.6 * s, z.z + fz * reach, .16 * s);
    const body = pillar(o, d, z.x, z.z, .25 * s, .05, 1.46 * s);
    let t = body, isHead = false;
    if (head !== null && (body === null || head < body + .12)) { t = head; isHead = true; }
    if (t === null || (best && best.t <= t)) continue;
    if ((z.st === 'out' || z.st === 'tear') && !throughHole(o, d, t, breaches[z.b])) continue;
    best = { id: z.id, t, head: isHead, x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
  }
  return best;
}
function sphere(o, d, x, y, z, r) {
  const a = o.x - x, b = o.y - y, c = o.z - z;
  const k = a * d.x + b * d.y + c * d.z, q = k * k - (a * a + b * b + c * c - r * r);
  if (q < 0) return null;
  const t = -k - Math.sqrt(q);
  return t > 0 ? t : null;
}
function pillar(o, d, x, z, r, lo, hi) {
  const a = d.x * d.x + d.z * d.z, ox = o.x - x, oz = o.z - z;
  if (a < 1e-9) return null;
  const k = ox * d.x + oz * d.z, q = k * k - a * (ox * ox + oz * oz - r * r);
  if (q < 0) return null;
  const t = Math.max(0, (-k - Math.sqrt(q)) / a), y = o.y + d.y * t;
  return (-k + Math.sqrt(q)) > 0 && y >= lo && y <= hi ? t : null;
}
export function throughHole(o, d, limit, b) {
  const dot = d.x * b.nx + d.z * b.nz;
  if (Math.abs(dot) < 1e-6) return false;
  const t = ((b.x - o.x) * b.nx + (b.z - o.z) * b.nz) / dot;
  if (t < 0) return (o.x - b.x) * b.nx + (o.z - b.z) * b.nz < 0; // shooter is standing in the opening
  if (t > limit) return true;
  const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
  const side = (px - b.x) * -b.nz + (pz - b.z) * b.nx;
  return Math.abs(side) < HOLE.w / 2 && py > 0 && py < HOLE.h;
}
