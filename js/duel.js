// Versus rules: who is alive, who hit who, and the score. The host runs this.
export const DUEL = { hp: 100, down: 6, shield: 3, mendAfter: 6, mend: 10, winAt: 10, minutes: 6 };

export class Duel {
  constructor(rules = {}) {
    this.rules = { ...DUEL, ...rules };
    this.players = {};
    this.phase = 'lobby'; // lobby, count, play, over
    this.timer = 0;
    this.events = [];
  }
  get list() { return Object.values(this.players); }
  emit(type, data) { this.events.push({ type, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }
  addPlayer(id, name) {
    this.players[id] = { id, name, hp: this.rules.hp, up: true, wait: 0, shield: 0, calm: 0, kills: 0, downs: 0, look: null };
  }
  removePlayer(id) { delete this.players[id]; }
  start() {
    for (const p of this.list) Object.assign(p, { hp: this.rules.hp, up: true, wait: 0, shield: 0, kills: 0, downs: 0 });
    this.phase = 'count';
    this.timer = 5;
  }
  update(dt) {
    if (this.phase === 'lobby' || this.phase === 'over') return;
    this.timer -= dt;
    if (this.phase === 'count') {
      if (this.timer <= 0) { this.phase = 'play'; this.timer = this.rules.minutes * 60; this.emit('go', {}); }
      return;
    }
    for (const p of this.list) {
      p.shield = Math.max(0, p.shield - dt);
      p.calm -= dt;
      if (!p.up) {
        p.wait -= dt;
        if (p.wait <= 0) { p.up = true; p.hp = this.rules.hp; p.shield = this.rules.shield; this.emit('back', { id: p.id }); }
      } else if (p.calm <= 0) p.hp = Math.min(this.rules.hp, p.hp + this.rules.mend * dt);
    }
    if (this.timer <= 0) this.finish();
  }
  finish() {
    this.phase = 'over';
    this.emit('over', {});
  }
  /** `from` shot at `to`. dmg 0 means the bullet passed close by. */
  shot(from, to, dmg, head) {
    const a = this.players[from], b = this.players[to];
    if (this.phase !== 'play' || !a || !b || a === b || !a.up || !b.up) return null;
    if (!(dmg > 0)) { this.emit('near', { from, to }); return 'near'; }
    if (b.shield > 0) { this.emit('blocked', { from, to }); return 'blocked'; }
    b.hp -= Math.min(dmg, 250);
    b.calm = this.rules.mendAfter;
    if (b.hp > 0) { this.emit('hit', { from, to, head: !!head }); return 'hit'; }
    b.hp = 0; b.up = false; b.wait = this.rules.down; b.downs++; a.kills++;
    this.emit('down', { from, to, head: !!head, a: a.name, b: b.name });
    if (a.kills >= this.rules.winAt) this.finish();
    return 'down';
  }
  snapshot() {
    return {
      phase: this.phase, timer: Math.max(0, Math.round(this.timer * 10) / 10), winAt: this.rules.winAt,
      p: this.list.map(p => ({ id: p.id, name: p.name, hp: Math.ceil(p.hp), up: p.up, wait: Math.ceil(p.wait), shield: p.shield > 0, kills: p.kills, downs: p.downs, look: p.look })),
    };
  }
}
