// Versus mode on the phone: find people through the camera and tell their phones they were hit.
import { Duel } from './duel.js';
import { aimAt, whoIs } from './looks.js';
import { bulletDamage, WEAPONS } from './weapons.js';
import { scatter } from './shooter.js';
import * as ui from './ui.js';
import { play, buzz } from './sound.js';
const { $ } = ui;
const SOFTEN = .65; // guns hit less hard than in Zombies, so a fight lasts longer than half a second

export class Versus {
  constructor(app) { this.app = app; this.phase = 'idle'; }
  startPlay({ alone = false } = {}) {
    this.phase = 'play'; this.alone = alone; this.sendIn = 0; this.snap = null; this.count = null; this.tally = { hits: 0, heads: 0 };
    this.app.shooter.equip(['carbine', 'shotgun', 'marksman', 'pistol']); this.app.shooter.start();
    ui.show('hud'); $('fix').hidden = true; $('threats').replaceChildren(); $('boxes').replaceChildren(); $('feed').replaceChildren(); ui.scores([]);
  }
  hostStart(players, looks) { const d = this.duel = new Duel(); players.forEach(p => { d.addPlayer(p.id, p.name); d.players[p.id].look = looks.get(p.id) || null; }); d.start(); }
  hostMessage(from, m) { if (this.duel && m.t === 'vs' && Number.isFinite(m.dmg)) this.duel.shot(from, m.to, m.dmg, m.head); }
  get me() { return this.snap?.p.find(p => p.id === this.app.net.id); }
  receive(s, events) { this.snap = s; events.forEach(e => this.event(e)); }

  event(e) {
    const id = this.app.net.id, mine = e.to === id, by = e.from === id;
    if (e.type === 'go') { play('wave'); ui.big('Fight', `First to ${this.snap.winAt}`, 1600); }
    if (e.type === 'near' && mine) { play('whizz'); buzz(12); }
    if (e.type === 'hit') { if (mine) { play('struck'); buzz([70, 30, 70]); ui.hurt(.6); } if (by) { ui.hitmark(e.head ? 'head' : ''); play(e.head ? 'head' : 'tick'); } }
    if (e.type === 'blocked' && by) { play('shield'); ui.feed('Shielded'); }
    if (e.type === 'down') {
      ui.feed(`${e.a} got ${e.b}${e.head ? ' in the head' : ''}`);
      if (mine) { play('down'); buzz([200, 80, 300]); ui.hurt(1); } if (by) { ui.hitmark('kill'); play('kill'); buzz(60); }
    }
    if (e.type === 'back' && e.id === id) { play('back'); ui.bigOff(); }
    if (e.type === 'over') this.app.duelOver(this.snap.p);
  }

  /** Works out who is in the crosshair. Two players: whoever it is. More: match their clothes. */
  who(box) {
    const others = this.snap.p.filter(p => p.id !== this.app.net.id);
    if (others.length === 1) return others[0].id;
    const m = whoIs(this.app.eyes.look(box), others); return m && m.id;
  }

  update(dt) {
    if (this.phase !== 'play') return;
    const { net, shooter, eyes, cam } = this.app;
    eyes.update(dt);
    if (!this.alone) {
      if (net.isHost) {
        this.duel.update(dt); const ev = this.duel.drain(), s = this.duel.snapshot();
        this.sendIn -= dt; if (ev.length || this.sendIn <= 0) { this.sendIn = .12; net.cast({ t: 's', s, e: ev }); }
        this.receive(s, ev);
      }
      if (!this.snap || this.phase !== 'play') return;
    }
    const me = this.alone ? { hp: 100, up: true, shield: false } : this.me; if (!me) return;
    const live = this.alone || (this.snap.phase === 'play' && me.up);
    shooter.update(dt, live, true, (id, spread) => this.shoot(id, spread));
    cam.setZoom(shooter.zoom);
    shooter.hud(me.hp, 100); ui.fadeHurt(dt, me.up ? Math.max(0, .7 - me.hp / 100) : .9);
    if (this.alone) { this.warmup(); return; }
    const s = this.snap, t = Math.ceil(s.timer);
    if (s.phase === 'count') { ui.headline('Spread out', `Starts in ${t}`); if (this.count !== t) { this.count = t; if (t > 0 && t < 4) { play('mark'); ui.big(String(t), '', 900); } } } else ui.headline(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, me.shield ? 'Shield up' : `First to ${s.winAt}`);
    ui.scores([...s.p].sort((a, b) => b.kills - a.kills).map(p => ({ text: `${p.name}  ${p.kills}`, me: p.id === net.id })));
    if (!me.up && s.phase === 'play') ui.big('You are down', `Back in ${me.wait}. Move to a new spot.`, 400);
  }
  shoot(id, spread) {
    const { eyes, net } = this.app, people = eyes.people; if (!people.length) return;
    const k = this.app.cam.focal / eyes.square.s, sums = new Map(); let near = null;
    for (let i = 0; i < WEAPONS[id].pellets; i++) {
      const [a, b] = scatter(spread), h = aimAt(people, .5 + a * k, .5 + b * k); if (!h) continue;
      if (h.near) { near = near || h.box; continue; }
      const q = sums.get(h.box) || { dmg: 0, head: false }; q.dmg += bulletDamage(id, eyes.metres(h.box), h.head, SOFTEN); q.head ||= h.head; sums.set(h.box, q);
    }
    if (this.alone) { for (const [box, q] of sums) { this.tally.hits++; if (q.head) this.tally.heads++; ui.hitmark(q.head ? 'head' : ''); play(q.head ? 'head' : 'tick'); ui.feed(`${Math.round(q.dmg)} damage at ${eyes.metres(box).toFixed(1)} m`); } return; }
    for (const [box, q] of sums) { const to = this.who(box); if (to) net.send({ t: 'vs', to, dmg: q.dmg, head: q.head }); else ui.feed('Not a player'); }
    if (!sums.size && near) { const to = this.who(near); if (to) net.send({ t: 'vs', to, dmg: 0 }); }
  }
  warmup() { // shows what the phone sees, for getting a feel for it
    const { eyes } = this.app, p = eyes.people;
    ui.headline('Warm-up', eyes.failed ? 'Person finder failed to start' : !eyes.ready ? 'Loading the person finder' : p.length ? (p.length === 1 ? '1 person seen' : p.length + ' people seen') : 'Point at a person');
    ui.scores([{ text: `${this.tally.hits} hits` }, { text: `${this.tally.heads} headshots` }]);
    this.outline(p);
  }
  outline(people, label) {
    const { eyes, cam } = this.app, host = $('boxes'), v = cam.v; while (host.children.length > people.length) host.lastChild.remove(); while (host.children.length < people.length) host.append(ui.el('div'));
    if (!people.length) return; const k = Math.max(innerWidth / v.videoWidth, innerHeight / v.videoHeight) * cam.zoom, q = eyes.square;
    people.forEach((b, i) => { const e = host.children[i], x = innerWidth / 2 + (q.x + b.x * q.s - v.videoWidth / 2) * k, y = innerHeight / 2 + (q.y + b.y * q.s - v.videoHeight / 2) * k; Object.assign(e.style, { left: x + 'px', top: y + 'px', width: b.w * q.s * k + 'px', height: b.h * q.s * k + 'px' }); e.textContent = label ?? eyes.metres(b).toFixed(1) + ' m'; });
  }
  clear() { this.phase = 'idle'; this.duel = null; this.snap = null; this.app.cam.setZoom(1); $('boxes').replaceChildren(); }
}
